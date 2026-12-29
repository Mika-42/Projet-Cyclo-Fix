function destination(path) {
  return path === '/change-password' ? path : '/account'
}
function requireAuth(req,res,next) {
  if (req.user) return next()
  if (req.method === 'GET') return res.redirect('/login?returnTo=' + encodeURIComponent(destination(req.path)))
  return res.redirect(303,'/login')
}
module.exports = {destination,requireAuth}
