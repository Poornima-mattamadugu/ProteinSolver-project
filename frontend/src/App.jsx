
import { useEffect, useState } from 'react'
import './App.css'
import ProteinViewer from './components/ProteinViewer.jsx'
import ResidueGraph from './components/ResidueGraph.jsx'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function App() {
  const [file, setFile] = useState(null)
  const [inputPdbUrl, setInputPdbUrl] = useState(null)
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [apiStatus, setApiStatus] = useState('checking')
  const [copied, setCopied] = useState(false)
  const [copiedCandidate, setCopiedCandidate] = useState(null)
  const [activeNav, setActiveNav] = useState('Overview')
// Create a temporary browser URL for the uploaded PDB file
useEffect(() => {
  if (!file) {
    setInputPdbUrl(null)
    return
  }

  const url = URL.createObjectURL(file)
  setInputPdbUrl(url)

  return () => {
    URL.revokeObjectURL(url)
  }
}, [file])
  // Interactive graph state
  const [graphPreview, setGraphPreview] = useState(null)
  const [graphCutoff, setGraphCutoff] = useState(8)
  const [graphLoading, setGraphLoading] = useState(false)
  const [graphError, setGraphError] = useState('')

  // Backend health check
  useEffect(() => {
    let active = true

    const checkBackend = async () => {
      try {
        const response = await fetch(`${API_URL}/health`)
        if (!response.ok) throw new Error('Backend unavailable')
        if (active) setApiStatus('online')
      } catch {
        if (active) setApiStatus('offline')
      }
    }

    checkBackend()
    const interval = setInterval(checkBackend, 15000)

    return () => {
      active = false
      clearInterval(interval)
    }
  }, [])

  // Build the adjustable visualization graph
  useEffect(() => {
    if (!file) {
      setGraphPreview(null)
      setGraphError('')
      setGraphLoading(false)
      return
    }

    let active = true
    const controller = new AbortController()

    const timer = setTimeout(async () => {
      setGraphLoading(true)
      setGraphError('')

      const formData = new FormData()
      formData.append('file', file)

      try {
        const response = await fetch(
          `${API_URL}/graph?cutoff=${graphCutoff}`,
          {
            method: 'POST',
            body: formData,
            signal: controller.signal,
          }
        )

        const data = await response.json()

        if (!response.ok || data.status !== 'success') {
          throw new Error(
            data.detail || 'Could not construct protein graph.'
          )
        }

        if (active) {
          setGraphPreview(data)
        }
      } catch (err) {
        if (err.name !== 'AbortError' && active) {
          setGraphError(
            err.message || 'Graph construction failed.'
          )
          setGraphPreview(null)
        }
      } finally {
        if (active) {
          setGraphLoading(false)
        }
      }
    }, 300)

    return () => {
      active = false
      clearTimeout(timer)
      controller.abort()
    }
  }, [file, graphCutoff])

  // PDB file selection
  const selectFile = (selectedFile) => {
    if (!selectedFile) return

    if (!selectedFile.name.toLowerCase().endsWith('.pdb')) {
      setError('Please select a file with the .pdb extension.')
      setFile(null)
      setResult(null)
      setGraphPreview(null)
      setGraphError('')
      return
    }

    setFile(selectedFile)
    setResult(null)
    setError('')
    setCopied(false)

    setGraphPreview(null)
    setGraphError('')
    setGraphCutoff(8)
  }

  const handleFileChange = (event) => {
    selectFile(event.target.files?.[0])
  }

  const handleDrop = (event) => {
    event.preventDefault()
    selectFile(event.dataTransfer.files?.[0])
  }

  // Original ProteinSolver sequence-design API
  const designProtein = async () => {
    if (!file) {
      setError('Please upload a PDB structure before starting the design.')
      return
    }

    setLoading(true)
    setError('')
    setResult(null)

    const formData = new FormData()
    formData.append('file', file)

    try {
      const response = await fetch(`${API_URL}/design`, {
        method: 'POST',
        body: formData,
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'Protein design failed.')
      }

      setResult(data)
      setActiveNav('Results')
    } catch (err) {
      setError(err.message || 'Unable to connect to the ProteinSolver API.')
    } finally {
      setLoading(false)
    }
  }

  const copySequence = async () => {
    if (!result?.sequence) return

    try {
      await navigator.clipboard.writeText(result.sequence)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Could not copy the sequence. Please select and copy it manually.')
    }
  }

  const copyCandidateSequence = async (sequence, rank) => {
    try {
      await navigator.clipboard.writeText(sequence)
      setCopiedCandidate(rank)
      setTimeout(() => setCopiedCandidate(null), 2000)
    } catch {
      setError('Could not copy this candidate. Please copy it manually.')
    }
  }

  const downloadFasta = () => {
    if (!result?.fasta) return

    const blob = new Blob([result.fasta], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')

    link.href = url
    link.download = 'designed_protein.fasta'
    link.click()

    URL.revokeObjectURL(url)
  }

  const navigateTo = (name, sectionId) => {
    setActiveNav(name)
    document.getElementById(sectionId)?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    })
  }

  const sequenceLines = result?.sequence
    ? result.sequence.match(/.{1,60}/g) || []
    : []

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">P</div>
          <div>
            <h2>Protein Design</h2>
            <span>GNN RESEARCH PROJECT</span>
          </div>
        </div>

        <div className="sidebar-label">WORKSPACE</div>

        <nav className="side-nav">
          <button
            className={activeNav === 'Overview' ? 'nav-item active' : 'nav-item'}
            onClick={() => navigateTo('Overview', 'overview')}
          >
            <span className="nav-icon">⌂</span>
            Overview
          </button>

          <button
            className={activeNav === 'Design' ? 'nav-item active' : 'nav-item'}
            onClick={() => navigateTo('Design', 'design')}
          >
            <span className="nav-icon">✳</span>
            Protein Design
          </button>

          <button
            className={activeNav === 'Results' ? 'nav-item active' : 'nav-item'}
            onClick={() => navigateTo('Results', 'results')}
          >
            <span className="nav-icon">▤</span>
            Design Results
          </button>

          <button
            className={activeNav === 'Methodology' ? 'nav-item active' : 'nav-item'}
            onClick={() => navigateTo('Methodology', 'methodology')}
          >
            <span className="nav-icon">⌘</span>
            Methodology
          </button>

          <button
            className={activeNav === 'Validation' ? 'nav-item active' : 'nav-item'}
            onClick={() => navigateTo('Validation', 'validation')}
          >
            <span className="nav-icon">✓</span>
            Validation
          </button>
        </nav>

        <div className="sidebar-bottom">
          <div className="model-card">
            <span className="model-indicator" />
            <div>
              <strong>Pretrained GNN</strong>
              <p>ProteinSolver model</p>
            </div>
          </div>
          <p className="sidebar-version">ProteinSolver Studio · v1.0</p>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb">
            Workspace <span>/</span> Protein Design Research
          </div>
          <div className="connection-status">
            <span className={`status-dot ${apiStatus}`} />
            {apiStatus === 'checking' && 'Checking backend'}
            {apiStatus === 'online' && 'Backend connected'}
            {apiStatus === 'offline' && 'Backend offline'}
          </div>
        </header>

        <div className="page-content">
          {/* PROJECT OVERVIEW */}
          <section className="welcome-section" id="overview">
            <div>
              <div className="eyebrow">AI-POWERED PROTEIN ENGINEERING</div>
              <h1 className="project-title">
                 Fast and Flexible Protein Design
              <span>Using Deep Graph Neural Networks</span>
              </h1>
              
              <p>
                An AI-powered inverse protein design system using a pretrained
                Graph Neural Network to generate and rank amino-acid sequences
                from three-dimensional protein structures.
              </p>
            </div>
            <div className="welcome-symbol" aria-hidden="true">
              <div className="orbit orbit-one" />
              <div className="orbit orbit-two" />
              <div className="orbit-core">α</div>
            </div>
          </section>

          <section className="overview-grid" aria-label="Project overview">
            <article className="overview-card">
              <div className="overview-icon cyan">⌘</div>
              <div className="overview-label">DESIGN METHOD</div>
              <strong>Inverse Folding</strong>
              <p>Structure to sequence</p>
            </article>

            <article className="overview-card">
              <div className="overview-icon purple">◈</div>
              <div className="overview-label">MODEL</div>
              <strong>Graph Neural Network</strong>
              <p>Pretrained ProteinSolver</p>
            </article>

            <article className="overview-card">
              <div className="overview-icon green">⟡</div>
              <div className="overview-label">INPUT FORMAT</div>
              <strong>PDB Structure</strong>
              <p>Protein chain A required</p>
            </article>

            <article className="overview-card">
              <div className="overview-icon orange">↗</div>
              <div className="overview-label">OUTPUT FORMAT</div>
              <strong>FASTA Sequence</strong>
              <p>Designed amino acids</p>
            </article>
          </section>

          {/* PROTEIN DESIGN */}
          <section className="section-block" id="design">
            <div className="section-heading">
              <div>
                <div className="eyebrow">START A NEW RUN</div>
                <h2>Design a protein</h2>
                <p>Upload your protein structure to generate a new sequence.</p>
              </div>
              <span className="step-tag">01 / INPUT</span>
            </div>

            <div className="workspace-card">
              <div className="upload-heading">
                <div>
                  <h3>Protein structure input</h3>
                  <p>
                    Select a PDB file containing the structure you want to redesign.
                  </p>
                </div>
                <span className="format-badge">.PDB FORMAT</span>
              </div>

              <label
                className={`upload-zone ${file ? 'has-file' : ''}`}
                onDragOver={(event) => event.preventDefault()}
                onDrop={handleDrop}
              >
                <input
                  type="file"
                  accept=".pdb"
                  onChange={handleFileChange}
                />
                <div className="upload-icon">↑</div>
                <strong>
                  {file ? 'PDB file selected' : 'Drop your PDB file here'}
                </strong>
                <span>
                  {file
                    ? 'Choose another file or keep this selection'
                    : 'or click to browse your computer'}
                </span>
                <small>Accepted format: .pdb</small>
              </label>

              {file && (
                <div className="file-details">
                  <div className="file-type-icon">PDB</div>
                  <div className="file-info">
                    <strong>{file.name}</strong>
                    <span>{formatSize(file.size)} · Ready for processing</span>
                  </div>
                  <button
                    className="remove-file"
                    onClick={() => {
                      setFile(null)
                      setResult(null)
                      setError('')
                      setGraphPreview(null)
                      setGraphError('')
                      setGraphLoading(false)
                      setGraphCutoff(8)
                    }}
                    aria-label="Remove selected file"
                  >
                    ×
                  </button>
                </div>
              )}

              {/* INTERACTIVE 3D RESIDUE GRAPH */}
              {file && (
                <ResidueGraph
                  graph={graphPreview}
                  cutoff={graphCutoff}
                  onCutoffChange={setGraphCutoff}
                  loading={graphLoading}
                  error={graphError}
                />
              )}

              {error && (
                <div className="error-message" role="alert">
                  <span>!</span>
                  {error}
                </div>
              )}

              <div className="design-actions">
                <div className="input-note">
                  <span>ⓘ</span>
                  The current API processes chain A.
                </div>
                <button
                  className="primary-button"
                  onClick={designProtein}
                  disabled={loading || apiStatus !== 'online'}
                >
                  {loading ? (
                    <>
                      <span className="spinner" />
                      Designing protein...
                    </>
                  ) : (
                    <>
                      Generate sequence <span>→</span>
                    </>
                  )}
                </button>
              </div>

              {loading && (
                <div className="loading-panel">
                  <div className="loading-bar"><span /></div>
                  <strong>Protein design is running</strong>
                  <p>
                    The pretrained model is processing your uploaded structure.
                  </p>
                  <small>
                    Please keep this page open until the operation finishes.
                  </small>
                </div>
              )}
            </div>
          </section>

          {/* DESIGN RESULTS */}
          <section className="section-block" id="results">
            <div className="section-heading">
              <div>
                <div className="eyebrow">MODEL OUTPUT</div>
                <h2>Design results</h2>
                <p>
                  Your generated sequence and run information will appear here.
                </p>
              </div>
              <span className="step-tag">02 / OUTPUT</span>
            </div>

            {!result && (
              <div className="empty-results">
                <div className="empty-icon">⌁</div>
                <h3>No design results yet</h3>
                <p>
                  Upload a PDB structure and select Generate sequence to see
                  your results here.
                </p>
              </div>
            )}

            {result && (
              <>
                <div className="success-banner">
                  <span className="success-check">✓</span>
                  <div>
                    <strong>Protein sequence generated successfully</strong>
                    <p>
                      Your request was processed by the ProteinSolver backend.
                    </p>
                  </div>
                  <span className="success-label">SUCCESS</span>
                </div>

                <div className="result-stats">
                  <article className="result-stat">
                    <span>INPUT LENGTH</span>
                    <strong>{result.original_length} <small>aa</small></strong>
                    <p>Original sequence</p>
                  </article>
                  <article className="result-stat">
                    <span>DESIGNED LENGTH</span>
                    <strong>{result.designed_length} <small>aa</small></strong>
                    <p>Generated sequence</p>
                  </article>
                  <article className="result-stat">
                    <span>PROTEIN CHAIN</span>
                    <strong>{result.chain}</strong>
                    <p>Processed chain</p>
                  </article>
                  <article className="result-stat">
                    <span>RUN STATUS</span>
                    <strong className="result-status">Complete</strong>
                    <p>API response received</p>
                  </article>
                </div>

                <div className="candidate-section">
                  <div className="candidate-section-heading">
                    <div>
                      <h3>Generated candidates</h3>
                      <p>
                        {result.candidate_count || result.candidates?.length || 1}
                        {' '}unique candidate sequence(s), ranked by mean log-probability.
                      </p>
                    </div>
                    <span className="candidate-count">
                      {result.candidate_count || result.candidates?.length || 1} CANDIDATE(S)
                    </span>
                  </div>

                  <div className="candidate-grid">
                    {(result.candidates?.length
                      ? result.candidates
                      : [{
                          sequence: result.sequence,
                          rank: 1,
                          mean_log_probability: null,
                        }]
                    ).map((candidate, index) => {
                      const rank = candidate.rank || index + 1

                      return (
                        <article className="candidate-card" key={rank}>
                          <div className="candidate-card-top">
                            <span className="candidate-rank">RANK #{rank}</span>
                            {rank === 1 && (
                              <span className="best-candidate-label">
                                TOP RANKED
                              </span>
                            )}
                          </div>

                          <div className="candidate-score">
                            <span>MEAN LOG-PROBABILITY</span>
                            <strong>
                              {Number.isFinite(candidate.mean_log_probability)
                                ? candidate.mean_log_probability.toFixed(6)
                                : 'Not available'}
                            </strong>
                          </div>

                          <p className="candidate-preview">
                            {candidate.sequence.slice(0, 96)}
                            {candidate.sequence.length > 96 ? '...' : ''}
                          </p>

                          <div className="candidate-card-footer">
                            <span>{candidate.sequence.length} amino acids</span>
                            <button
                              type="button"
                              className="secondary-button"
                              onClick={() =>
                                copyCandidateSequence(candidate.sequence, rank)
                              }
                            >
                              {copiedCandidate === rank
                                ? '✓ Copied'
                                : '▣ Copy sequence'}
                            </button>
                          </div>
                        </article>
                      )
                    })}
                  </div>
                </div>

                <div className="workspace-card sequence-card">
                  <div className="sequence-heading">
                    <div>
                      <h3>Designed amino-acid sequence</h3>
                      <p>{result.input_file} · Chain {result.chain}</p>
                    </div>
                    <div className="sequence-actions">
                      <button
                        className="secondary-button"
                        onClick={copySequence}
                      >
                        {copied ? '✓ Copied' : '▣ Copy sequence'}
                      </button>
                      <button
                        className="primary-button small-button"
                        onClick={downloadFasta}
                      >
                        ↓ Download FASTA
                      </button>
                    </div>
                  </div>

                  <div className="sequence-viewer">
                    {sequenceLines.map((line, index) => (
                      <div className="sequence-line" key={index}>
                        <span className="line-number">
                          {String(index * 60 + 1).padStart(4, '0')}
                        </span>
                        <code>{line}</code>
                      </div>
                    ))}
                  </div>

                  <div className="sequence-footer">
                    <span>{result.sequence.length} amino-acid characters</span>
                    <span>60 characters per line</span>
                  </div>
                </div>

                <div className="science-note">
                  <strong>Important scientific note</strong>
                  <p>
                    This result is a generated sequence, not proof that the
                    protein will fold into the original structure. Structural
                    prediction and validation (for example, comparing predicted
                    and target structures) are separate steps and are not
                    calculated by this API response.
                  </p>
                </div>
              </>
            )}
          </section>

          {/* PROTEIN 3D VIEWER */}
<ProteinViewer
  inputPdbUrl={inputPdbUrl}
  designCompleted={Boolean(result)}
/>

{/* METHODOLOGY */}
<section
  className="section-block methodology-section"
  id="methodology"
>
            <div className="section-heading">
              <div>
                <div className="eyebrow">RESEARCH APPROACH</div>
                <h2>Project Methodology</h2>
                <p>
                  The complete computational workflow used for inverse protein design.
                </p>
              </div>
              <span className="step-tag">05 STAGES</span>
            </div>

            <div className="methodology-grid">
              <article className="method-card">
                <span className="method-number">01</span>
                <div className="method-icon">▤</div>
                <h3>Protein Structure Input</h3>
                <p>
                  Upload a PDB file containing the target protein structure.
                  The backend reads the structure and processes chain A.
                </p>
              </article>

              <article className="method-card">
                <span className="method-number">02</span>
                <div className="method-icon">⌘</div>
                <h3>Residue Graph Construction</h3>
                <p>
                  Represent amino-acid residues as graph nodes and spatial
                  interactions as edges to capture structural relationships.
                </p>
              </article>

              <article className="method-card">
                <span className="method-number">03</span>
                <div className="method-icon">✳</div>
                <h3>Pretrained ProteinSolver GNN</h3>
                <p>
                  Process the residue interaction graph using the pretrained
                  Graph Neural Network to estimate amino-acid probabilities.
                </p>
              </article>

              <article className="method-card">
                <span className="method-number">04</span>
                <div className="method-icon">⇩</div>
                <h3>Sequence Generation and Ranking</h3>
                <p>
                  Generate candidate sequences, remove duplicate candidates,
                  and rank the unique sequences using mean log-probability.
                </p>
              </article>

              <article className="method-card">
                <span className="method-number">05</span>
                <div className="method-icon">◇</div>
                <h3>Structure Prediction and Validation</h3>
                <p>
                  Predict candidate 3D structures using a separate structure
                  prediction tool and compare them with the target structure.
                </p>
              </article>
            </div>

            <div className="method-note">
              <strong>Scientific distinction</strong>
              <p>
                Sequence generation and structure validation are separate
                computational stages. A high sequence score alone does not
                establish that a candidate folds into the target structure.
              </p>
            </div>
          </section>

          {/* STRUCTURE VALIDATION */}
          <section
            className="section-block validation-section"
            id="validation"
          >
            <div className="section-heading">
              <div>
                <div className="eyebrow">STRUCTURAL EVALUATION</div>
                <h2>Structure Validation</h2>
                <p>
                  Track the available predicted structures and their validation status.
                </p>
              </div>
              <span className="step-tag">PREDICTION STATUS</span>
            </div>

            <div className="validation-grid">
              <article className="validation-card">
                <div className="validation-card-top">
                  <span>Candidate 01</span>
                  <span className="validation-status available">
                    REPORT AVAILABLE
                  </span>
                </div>
                <h3>Predicted structure</h3>
                <p>
                  A predicted PDB structure and a validation report are present
                  in the project output directory.
                </p>
                <div className="validation-file">candidate_1.pdb</div>
                <div className="validation-file">
                  candidate_1_validation.txt
                </div>
              </article>

              <article className="validation-card">
                <div className="validation-card-top">
                  <span>Candidate 02</span>
                  <span className="validation-status pending">
                    VALIDATION PENDING
                  </span>
                </div>
                <h3>Predicted structure</h3>
                <p>
                  A predicted PDB structure is available. Its validation
                  report has not yet been added to this output directory.
                </p>
                <div className="validation-file">candidate_2.pdb</div>
              </article>

              <article className="validation-card">
                <div className="validation-card-top">
                  <span>Candidate 03</span>
                  <span className="validation-status pending">
                    PREDICTION PENDING
                  </span>
                </div>
                <h3>Awaiting prediction</h3>
                <p>
                  The candidate sequence exists, but a predicted PDB structure
                  is not currently available in the output directory.
                </p>
                <div className="validation-file">
                  Sequence available separately
                </div>
              </article>
            </div>

            <div className="method-note">
              <strong>Validation metrics</strong>
              <p>
                TM-score and aligned RMSD are used to compare predicted
                structures with the target. Open the saved Candidate 01
                validation report for its recorded numerical results.
                These metrics are not generated by the sequence-design API.
              </p>
            </div>
          </section>

          {/* WORKFLOW */}
          <section className="section-block workflow-section">
            <div className="section-heading">
              <div>
                <div className="eyebrow">HOW IT WORKS</div>
                <h2>Design workflow</h2>
                <p>
                  A simple view of the processing pipeline used in this project.
                </p>
              </div>
            </div>

            <div className="workflow-grid">
              <article className="workflow-step">
                <span>01</span>
                <div className="workflow-symbol">▤</div>
                <h3>Structure input</h3>
                <p>
                  Upload a PDB file. The backend extracts chain A and its
                  structural information.
                </p>
              </article>

              <div className="workflow-arrow">→</div>

              <article className="workflow-step">
                <span>02</span>
                <div className="workflow-symbol">⌘</div>
                <h3>Graph processing</h3>
                <p>
                  The protein structure is represented as a graph for the
                  pretrained GNN.
                </p>
              </article>

              <div className="workflow-arrow">→</div>

              <article className="workflow-step">
                <span>03</span>
                <div className="workflow-symbol">✳</div>
                <h3>Sequence design</h3>
                <p>
                  The model predicts amino acids using the MAP selection strategy.
                </p>
              </article>

              <div className="workflow-arrow">→</div>

              <article className="workflow-step">
                <span>04</span>
                <div className="workflow-symbol">⇩</div>
                <h3>FASTA output</h3>
                <p>
                  View the generated sequence and download it for further analysis.
                </p>
              </article>
            </div>
          </section>

          <footer className="page-footer">
            <div>
              <strong>
                Fast and Flexible Protein Design Using Deep Graph Neural Networks
              </strong>
            </div>
            <span>Powered by the pretrained ProteinSolver model</span>
          </footer>
        </div>
      </main>
    </div>
  )
}

export default App
