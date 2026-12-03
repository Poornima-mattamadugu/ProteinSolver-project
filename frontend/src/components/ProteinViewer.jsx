
import { useEffect, useRef, useState } from 'react'
import * as $3Dmol from '3dmol'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

function ProteinModel({ title, file, color, label }) {
  const viewerRef = useRef(null)
  const containerRef = useRef(null)

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    let viewer = null
    let cancelled = false

    async function loadProtein() {
      try {
        setLoading(true)
        setLoadError('')

        if (!file) {
          throw new Error('Protein structure file is missing.')
        }

        const response = await fetch(file)

        if (!response.ok) {
          throw new Error(`PDB loading failed: HTTP ${response.status}`)
        }

        const pdbData = await response.text()

        if (!pdbData.includes('ATOM')) {
          throw new Error('Invalid PDB file: ATOM records not found.')
        }

        if (cancelled || !containerRef.current) return

        viewer = $3Dmol.createViewer(
          containerRef.current,
          {
            backgroundColor: '#091426',
          }
        )

        if (!viewer) {
          throw new Error('Could not initialize the 3D viewer.')
        }

        viewer.addModel(pdbData, 'pdb')

        viewer.setStyle({}, {
          cartoon: {
            color: color,
          },
        })

        viewer.zoomTo()
        viewer.render()

        if (!cancelled) {
          viewerRef.current = viewer
        }

      } catch (error) {
        console.error(`${title} viewer error:`, error)

        if (!cancelled) {
          setLoadError(error.message)
        }

      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    loadProtein()

    return () => {
      cancelled = true

      viewer?.clear()
      viewerRef.current = null
    }

  }, [file, color, title])

  return (
    <article className="protein-model-card">

      <div className="protein-model-heading">
        <h3>{title}</h3>
        <span>{label}</span>
      </div>

      <div
        ref={containerRef}
        className="protein-3d-canvas"
      />

      {loading && (
        <div className="protein-viewer-empty">
          Loading protein structure...
        </div>
      )}

      {loadError && (
        <div className="protein-viewer-empty">
          {loadError}
        </div>
      )}

      <div className="protein-model-controls">
        <span>Drag to rotate · Scroll to zoom</span>

        <button
          type="button"
          onClick={() => {
            viewerRef.current?.zoomTo()
            viewerRef.current?.render()
          }}
        >
          Reset view
        </button>
      </div>

    </article>
  )
}

export default function ProteinViewer({
  inputPdbUrl,
  designCompleted,
}) {
  const predictedPdbUrl = designCompleted
    ? `${API_URL}/predicted-structure/candidate_1`
    : null

  return (
    <section className="section-block" id="protein-viewer">

      <div className="section-heading">
        <div>
          <div className="eyebrow">
            3D STRUCTURE VISUALIZATION
          </div>

          <h2>Original vs Predicted Protein</h2>

          <p>
            Compare the original protein with the redesigned
            protein structure predicted using ESMFold.
          </p>
        </div>

        <span className="step-tag">03 / 3D VIEW</span>
      </div>

      {!inputPdbUrl ? (
        <div className="protein-viewer-empty">
          <h3>No protein structure loaded</h3>
          <p>Upload a PDB file to begin.</p>
        </div>
      ) : (
        <div className="protein-model-grid">

          <ProteinModel
            title="Original Input Protein"
            label="ORIGINAL STRUCTURE"
            file={inputPdbUrl}
            color="#42d6e9"
          />

          {designCompleted && (
            <ProteinModel
              title="Predicted Designed Protein"
              label="ESMFOLD PREDICTION"
              file={predictedPdbUrl}
              color="#a78bfa"
            />
          )}

        </div>
      )}

    </section>
  )
}
