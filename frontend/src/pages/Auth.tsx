import { useState, type FormEvent } from "react"
import { Link, useNavigate } from "react-router-dom"
import { ArrowLeft, ArrowRight, Fingerprint } from "lucide-react"
import { Brand, MockTag } from "../components/common"
import { Button } from "../components/ui/button"
import { demoLogin, enterDemo } from "../services/demoAuth"
import { useWorkspace } from "../stores/workspace"
export default function Auth({ register = false }: { register?: boolean }) {
  const [email, setEmail] = useState(""),
    [name, setName] = useState(""),
    [password, setPassword] = useState("")
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false)
  const navigate = useNavigate(),
    setProfile = useWorkspace((s) => s.setName)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError("")
    try {
      setProfile(await enterDemo(email, password, register ? name : undefined))
      navigate("/overview")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to open the local profile.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="auth-page">
      <header className="public-bar">
        <Brand />
        <Link to="/" className="text-link">
          <ArrowLeft size={14} /> Home
        </Link>
      </header>
      <main className="auth-card">
        <div className="flex items-center justify-between">
          <span className="instrument cyan">
            <Fingerprint />
          </span>
          <MockTag />
        </div>
        <h1>{register ? "Create a demo profile" : "Welcome back"}</h1>
        <p>Use invented credentials for this browser-only demo workspace.</p>
        <form onSubmit={submit}>
          {register && (
            <label>
              Display name
              <input
                required
                maxLength={40}
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="off"
              />
            </label>
          )}
          <label>
            Demo email
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="off"
              placeholder="you@example.test"
            />
          </label>
          <label>
            Demo password
            <input
              type="password"
              required
              minLength={register ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={register ? "new-password" : "off"}
              placeholder={register ? "At least 8 characters" : "Enter demo password"}
            />
          </label>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <Button disabled={busy} variant="primary">
            {busy ? "Opening workspace…" : register ? "Create profile" : "Log in"}
            <ArrowRight size={15} />
          </Button>
        </form>
        {!register && (
          <button
            className="text-link"
            onClick={() => {
              setEmail(demoLogin.email)
              setPassword(demoLogin.password)
              setError("")
            }}
          >
            Fill sample credentials
          </button>
        )}
        <div className="auth-foot">
          {register ? "Already have a profile?" : "New to Nexus?"}{" "}
          <Link to={register ? "/login" : "/register"}>
            {register ? "Log in" : "Create a profile"}
          </Link>
        </div>
      </main>
    </div>
  )
}
