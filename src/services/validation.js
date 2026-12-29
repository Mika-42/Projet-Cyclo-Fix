const clean = v => typeof v === 'string' ? v.trim() : ''
const normalizeEmail = v => clean(v).toLowerCase()
function validateEmail(value) {
  const email = normalizeEmail(value)
  const [local,domain] = email.split('@')
  return email.length <= 254 && local.length <= 64 &&
    /^[^\s@.\x00-\x1f\x7f]+(?:\.[^\s@.\x00-\x1f\x7f]+)*@[^\s@]+$/u.test(email) &&
    /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(domain)
}
function validatePassword(v) {
  return typeof v === 'string' && v.length <= 256 && [...v].length >= 10 && /[0-9]/.test(v)
}
function passwordErrors(body, key = 'newPassword') {
  const errors = {}
  if (!validatePassword(body[key])) errors[key] = '10 caractères minimum dont un chiffre, 256 unités UTF-16 maximum.'
  if (!body.confirmPassword || body[key] !== body.confirmPassword) errors.confirmPassword = 'Confirmation différente.'
  return errors
}
function registration(body = {}) {
  const errors = passwordErrors(body, 'password')
  const values = {email: normalizeEmail(body.email)}
  if (!validateEmail(values.email)) errors.email = 'Adresse invalide.'
  for (const key of ['firstName','lastName']) {
    values[key] = clean(body[key])
    if (!values[key] || values[key].length > 100 || values[key].includes('\0')) errors[key] = 'Saisissez entre 1 et 100 caractères.'
  }
  return {values, errors}
}
module.exports = {normalizeEmail, validateEmail, validatePassword, passwordErrors, registration}
