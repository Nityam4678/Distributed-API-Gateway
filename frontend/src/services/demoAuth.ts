type Account = { name: string; salt: string; hash: string }
const key = "nexus-demo-accounts-v1"
const demoEmail = "operator@nexus.test"
export const demoLogin = { email: demoEmail, password: "nexus-demo" }
function accounts(): Record<string, Account> {
  return JSON.parse(localStorage.getItem(key) || "{}")
}
function hex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, "0")).join("")
}
async function digest(password: string, salt: string) {
  const encoder = new TextEncoder()
  const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, [
    "deriveBits",
  ])
  const hash = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", iterations: 160000, salt: encoder.encode(salt) },
    material,
    256,
  )
  return hex(hash)
}
export async function enterDemo(email: string, password: string, registerName?: string) {
  const id = email.trim().toLowerCase()
  if (registerName === undefined && id === demoEmail && password === demoLogin.password)
    return "Demo operator"
  const saved = accounts()
  if (registerName !== undefined) {
    if (!registerName.trim()) throw new Error("Enter a display name.")
    if (id === demoEmail || Object.hasOwn(saved, id))
      throw new Error("This demo email already has a profile in this browser.")
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)).buffer)
    saved[id] = { name: registerName.trim(), salt, hash: await digest(password, salt) }
    localStorage.setItem(key, JSON.stringify(saved))
    return saved[id].name
  }
  const account = Object.hasOwn(saved, id) ? saved[id] : undefined
  if (!account || account.hash !== (await digest(password, account.salt)))
    throw new Error("The demo email or password is incorrect.")
  return account.name
}
