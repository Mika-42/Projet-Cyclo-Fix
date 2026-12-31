const paths = {}
const messages = {
  200:'Page HTML',303:'Redirection après succès',400:'Saisie invalide',401:'Email ou mot de passe incorrect.',
  403:'Formulaire expiré.',409:'Un compte existe déjà avec cet email.',429:'Trop de tentatives.'
}
const names = {
  '/':'Accueil','/register':'Créer un compte','/login':'Se connecter','/logout':'Se déconnecter',
  '/forgot-password':'Demander un code','/reset-password':'Réinitialiser le mot de passe',
  '/account':'Mon compte','/change-password':'Modifier mon mot de passe'
}
const privatePages = ['/account','/change-password']
for (const [path,summary] of Object.entries(names)) {
  const tags = [privatePages.includes(path)?'Espace client':'Public']
  paths[path] = {}
  if (path !== '/logout') paths[path].get = {tags,summary,
    ...(privatePages.includes(path)?{security:[{Session:[]}]}:{}),
    ...(path==='/account'?{description:'Affiche prénom, nom, adresse électronique et date de création du compte connecté. Exige une session valide (cookie sid, deux heures). Après un changement de mot de passe (?info=password-changed), affiche « Mot de passe modifié. ».'}:{}),
    ...(path==='/change-password'?{description:'Formulaire avec jeton CSRF. Exige une session valide (cookie sid) ; sinon redirection vers /login?returnTo=%2Fchange-password.'}:{}),
    responses:{
    200:{description:'Page HTML EJS'},
    ...(privatePages.includes(path)?{302:{description:'Connexion requise, retour interne uniquement.'}}:{})
  }}
}
function form(path,fields,location,details,statuses) {
  const required = ['_csrf',...fields.split(' ').filter(Boolean)]
  const properties = {}
  for (const field of required) {
    const schema = properties[field] = {type:'string',minLength:1}
    if (field==='email') Object.assign(schema,{format:'email',maxLength:254})
    if (field.endsWith('Name')) schema.maxLength = 100
    if (field==='code') schema.pattern = '^[0-9]{6}$'
    if (/password/i.test(field)) Object.assign(schema,{format:'password',maxLength:256,writeOnly:true})
    if (field==='newPassword' || field==='password' && path==='/register')
      Object.assign(schema,{minLength:10,pattern:'[0-9]'})
    if (field==='confirmPassword') schema.description = 'Doit correspondre au mot de passe choisi.'
  }
  if (path==='/login') properties.returnTo = {type:'string',enum:privatePages}
  const responses = {303:{description:details,headers:{Location:{schema:{type:'string'},description:location}}}}
  for (const status of [403,...statuses]) responses[status] = {description:messages[status]}
  paths[path].post = {
    ...(path==='/change-password'?{security:[{Session:[]}],
      description:'Exige une session et le champ _csrf. Jeton absent ou invalide : 403. Jeton valide sans session : 303 vers /login.'}:{}),
    tags:[privatePages.includes(path)?'Espace client':'Public'],summary:names[path],
    requestBody:{required:true,content:{'application/x-www-form-urlencoded':{schema:{type:'object',properties,required}}}},
    responses
  }
}
form('/register','firstName lastName email password confirmPassword','/account','Session ouverte, cookie sid créé.',[400,409])
form('/login','email password','/account ou /change-password','Session ouverte, cookie sid créé.',[400,401,429])
form('/logout','','/login?info=logout','Vous êtes déconnecté (cookie sid supprimé)',[])
form('/change-password','currentPassword newPassword confirmPassword','/account?info=password-changed ou /login','Mot de passe modifié. Session actuelle conservée, autres révoquées. Sans session, retour à la connexion.',[400])
form('/forgot-password','email','/forgot-password?info=code-requested','Si un compte existe avec cet email, un code a été créé. Appelez-nous au 03 84 00 00 00.',[400,429])
form('/reset-password','email code newPassword confirmPassword','/login?info=password-reset','Mot de passe changé, connectez-vous.',[400,429])
const error = description => ({description,content:{'application/json':{schema:{type:'object',properties:{error:{type:'string'}}}}}})
paths['/api/counter/reset-code'] = {post:{
  tags:['Comptoir'],summary:'Lire le code actif sans le consommer (15 minutes, cinq erreurs maximum)',
  security:[{Counter:[]}],
  requestBody:{required:true,content:{'application/json':{schema:{type:'object',required:['email'],properties:{email:{type:'string',format:'email',maxLength:254}}},
    example:{email:'client@example.test'}}}},
  responses:{
    200:{description:'Code actif',content:{'application/json':{schema:{type:'object',properties:{
      code:{type:'string',pattern:'^[0-9]{6}$'},expiresAt:{type:'string',format:'date-time'}
    }},example:{code:'000123',expiresAt:'2026-12-04T15:15:00.000Z'}}}},
    400:error('Adresse invalide'),401:error('Clé absente ou incorrecte'),404:error('Aucun code actif'),429:error('Trop de tentatives')
  }
}}
module.exports = {
  openapi:'3.0.3',paths,
  info:{title:'Cyclo’Fix',version:'1.0.0',description:
    'Utilisez les pages HTML pour les formulaires. Reprenez le champ caché _csrf du GET avec les mêmes cookies browser et sid (session de deux heures). Le jeton change avec la session. Pour le comptoir, utilisez Authorize puis Try it out avec une adresse ayant demandé un code.'},
  components:{securitySchemes:{Session:{type:'apiKey',in:'cookie',name:'sid'},Counter:{type:'apiKey',in:'header',name:'X-Counter-Key'}}}
}
