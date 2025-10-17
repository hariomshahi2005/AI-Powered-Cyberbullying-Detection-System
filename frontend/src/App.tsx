import { Link, Outlet, useLocation } from 'react-router-dom'
import type { RouteObject } from 'react-router-dom'
import './App.css'

function Header() {
  const location = useLocation()
  return (
    <header className="header">
      <div className="container">
        <h1 className="brand">AI Cyberbullying Detection</h1>
        <nav className="nav">
          <Link className={location.pathname === '/' ? 'active' : ''} to="/">Home</Link>
          <Link className={location.pathname.startsWith('/bulk') ? 'active' : ''} to="/bulk">Bulk Analysis</Link>
        </nav>
      </div>
    </header>
  )
}

function Footer() {
  return (
    <footer className="footer">
      <div className="container">
        <p>© {new Date().getFullYear()} AI Cyberbullying Detection</p>
      </div>
    </footer>
  )
}

function Layout() {
  return (
    <div className="layout">
      <Header />
      <main className="main container">
        <Outlet />
      </main>
      <Footer />
    </div>
  )
}

import { useMemo, useState } from 'react'
import Papa from 'papaparse'
import type { ParseResult } from 'papaparse'
import { analyzeText, analyzeBulk, type PredictionResult, type BulkItemOutput } from './services/api'

function ConfidenceBars({ scores }: { scores?: Record<string, number> }) {
  const entries = useMemo(() => {
    return scores ? Object.entries(scores).sort((a, b) => b[1] - a[1]) : []
  }, [scores])
  if (!entries.length) return null
  return (
    <div className="result-bars">
      {entries.map(([label, value]) => (
        <div key={label} className="result-bar">
          <div className="label">{label}</div>
          <div className="track"><div className="fill" style={{ width: `${Math.round(value * 100)}%` }}></div></div>
          <div className="pct">{Math.round(value * 100)}%</div>
        </div>
      ))}
    </div>
  )
}

function HomePage() {
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<PredictionResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function onAnalyze() {
    setError(null)
    setResult(null)
    setLoading(true)
    try {
      const res = await analyzeText(text)
      setResult(res)
    } catch (e: any) {
      setError(e?.message || 'Failed to analyze')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="section">
      <h2>Analyze a message</h2>
      <p>Enter text to detect potential cyberbullying.</p>
      <textarea className="textarea" rows={8} placeholder="Type or paste text here..." value={text} onChange={(e) => setText(e.target.value)} />
      <div className="actions">
        <button className="btn" onClick={() => setText('')}>Clear</button>
        <button className="btn primary" disabled={!text.trim() || loading} onClick={onAnalyze}>{loading ? 'Analyzing...' : 'Analyze'}</button>
      </div>
      {error && <div className="banner">{error}</div>}
      {result && (
        <div className="panel">
          <div className="grid cols-2">
            <div>
              <div><strong>Predicted:</strong> {result.label}</div>
              <div><strong>Confidence:</strong> {Math.round(result.confidence * 100)}%</div>
            </div>
            <div>{result.scores && <ConfidenceBars scores={result.scores} />}</div>
          </div>
        </div>
      )}
    </section>
  )
}

function BulkPage() {
  const [rows, setRows] = useState<{ id: string; text: string }[]>([])
  const [loading, setLoading] = useState(false)
  const [results, setResults] = useState<BulkItemOutput[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  function onFile(file: File) {
    setError(null)
    setResults(null)
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (res: ParseResult<any>) => {
        const parsed = (res.data as any[]).map((r, idx) => ({ id: String(r.id ?? idx + 1), text: String(r.text ?? '') }))
        const filtered = parsed.filter((r) => r.text.trim())
        setRows(filtered)
      },
      error: (err: Error) => setError(err.message),
    })
  }

  async function onAnalyze() {
    if (!rows.length) return
    setLoading(true)
    setError(null)
    try {
      const output = await analyzeBulk(rows)
      setResults(output)
    } catch (e: any) {
      setError(e?.message || 'Failed to analyze')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="section">
      <h2>Bulk analysis</h2>
      <p>Upload a CSV with columns <code>id</code> (optional) and <code>text</code>.</p>
      <input type="file" accept=".csv" onChange={(e) => e.target.files && e.target.files[0] && onFile(e.target.files[0])} />
      <div className="actions">
        <button className="btn" onClick={() => { setRows([]); setResults(null); }}>Clear</button>
        <button className="btn primary" disabled={!rows.length || loading} onClick={onAnalyze}>{loading ? 'Analyzing...' : 'Analyze CSV'}</button>
      </div>
      <div className="hint">Max 5MB CSV. UTF-8 encoded.</div>

      {error && <div className="banner">{error}</div>}
      {!!rows.length && !results && <div className="hint">Ready: {rows.length} rows</div>}

      {results && (
        <div className="panel">
          <table className="table">
            <thead>
              <tr>
                <th style={{width: 60}}>ID</th>
                <th>Text</th>
                <th style={{width: 140}}>Predicted</th>
                <th style={{width: 120}}>Confidence</th>
              </tr>
            </thead>
            <tbody>
              {results.map(r => (
                <tr key={r.id}>
                  <td>{r.id}</td>
                  <td>{r.text}</td>
                  <td>{r.label}</td>
                  <td>{Math.round(r.confidence * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export function getRoutes(): RouteObject[] {
  return [
    {
      path: '/',
      element: <Layout />,
      children: [
        { index: true, element: <HomePage /> },
        { path: 'bulk', element: <BulkPage /> },
      ],
    },
  ]
}

export default function App() {
  return <Layout />
}
