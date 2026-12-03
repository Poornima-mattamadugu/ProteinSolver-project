
import { useEffect, useRef, useState } from 'react'
import * as $3Dmol from '3dmol'
import './ResidueGraph.css'

export default function ResidueGraph({
  graph,
  cutoff,
  onCutoffChange,
  loading = false,
  error = '',
}) {
  const containerRef = useRef(null)
  const viewerRef = useRef(null)
  const [showNodes, setShowNodes] = useState(false)
  const [showEdges, setShowEdges] = useState(false)

  useEffect(() => {
    if (!graph || !containerRef.current || !graph.nodes?.length) return

    let viewer

    try {
      const element = containerRef.current

      // Clear any previous viewer before creating a new one.
      element.innerHTML = ''

      viewer = $3Dmol.createViewer(element, {
        backgroundColor: '#091426',
        antialias: true,
      })

      // Create a PDB model from the actual C-alpha coordinates.
      // This allows 3Dmol.js to calculate the correct zoom and center.
      const pdbText = graph.nodes.map((node, index) => {
        const serial = String(index + 1).padStart(5, ' ')
        const atomName = ' CA '
        const residue = (node.residue || 'GLY').padEnd(3, ' ').slice(0, 3)
        const chain = 'A'
        const residueNumber = String(
          Number.parseInt(node.pdb_number, 10) || index + 1
        ).padStart(4, ' ')

        const x = Number(node.x).toFixed(3).padStart(8, ' ')
        const y = Number(node.y).toFixed(3).padStart(8, ' ')
        const z = Number(node.z).toFixed(3).padStart(8, ' ')

        return `ATOM  ${serial} ${atomName} ${residue} ${chain}${residueNumber}    ${x}${y}${z}  1.00  0.00           C`
      }).join('\n')

      viewer.addModel(`${pdbText}\nEND\n`, 'pdb')

      // Draw residue nodes using their actual 3D positions.
      viewer.setStyle({}, {
        sphere: {
          radius: 0.65,
          color: '#32d6e5',
          opacity: 0.95,
        },
      })

      // Draw spatial interaction edges.
      const nodeById = new Map(
        graph.nodes.map((node) => [node.id, node])
      )

      graph.edges.forEach((edge) => {
        const source = nodeById.get(edge.source)
        const target = nodeById.get(edge.target)

        if (!source || !target) return

        viewer.addCylinder({
          start: {
            x: Number(source.x),
            y: Number(source.y),
            z: Number(source.z),
          },
          end: {
            x: Number(target.x),
            y: Number(target.y),
            z: Number(target.z),
          },
          radius: 0.075,
          color: '#278da9',
          opacity: 0.55,
          fromCap: 1,
          toCap: 1,
        })
      })

      viewer.zoomTo()
      viewer.render()
      viewerRef.current = viewer
    } catch (err) {
      console.error('3D graph rendering failed:', err)
    }

    return () => {
      viewer?.clear()
      if (viewerRef.current === viewer) {
        viewerRef.current = null
      }
    }
  }, [graph])

  const resetView = () => {
    viewerRef.current?.zoomTo()
    viewerRef.current?.render()
  }

  if (!graph) {
    return (
      <section className="residue-graph-section">
        <div className="residue-graph-heading">
          <div>
            <div className="graph-eyebrow">STRUCTURAL ANALYSIS</div>
            <h3>Protein Graph Construction</h3>
            <p>
              Convert the uploaded protein structure into a spatial graph
              where residues are nodes and nearby residues are connected
              by interaction edges.
            </p>
          </div>
          <span className="graph-tag">GRAPH VIEW</span>
        </div>

        <div className="graph-empty-state">
          {loading ? (
            <>
              <div className="graph-loader" />
              <strong>Constructing protein graph...</strong>
              <p>Calculating residue positions and spatial interactions.</p>
            </>
          ) : (
            <>
              <strong>Upload a PDB structure to construct its graph</strong>
              <p>
                The 3D residue interaction network will appear here
                automatically after upload.
              </p>
            </>
          )}
        </div>

        {error && <p className="graph-error">{error}</p>}
      </section>
    )
  }

  const nodes = graph.nodes || []
  const edges = graph.edges || []

  return (
    <section className="residue-graph-section" id="graph-construction">
      <div className="residue-graph-heading">
        <div>
          <div className="graph-eyebrow">STRUCTURAL ANALYSIS</div>
          <h3>Protein Graph Construction</h3>
          <p>
            The uploaded protein structure is represented as a 3D graph.
            Each residue is a node, and each spatial interaction is an edge.
          </p>
        </div>
        <span className="graph-tag">3D GRAPH VIEW</span>
      </div>

      <div className="graph-cutoff-panel">
        <div className="graph-cutoff-label">
          <div>
            <strong>CA Distance Cutoff</strong>
            <p>
              Connect residues when their C-alpha distance is within
              the selected threshold.
            </p>
          </div>
          <strong className="cutoff-value">
            {Number(cutoff).toFixed(1)} Å
          </strong>
        </div>

        <input
          className="graph-cutoff-slider"
          type="range"
          min="4"
          max="12"
          step="0.5"
          value={cutoff}
          onChange={(event) => onCutoffChange(Number(event.target.value))}
          aria-label="C-alpha distance cutoff"
        />

        <div className="cutoff-range-labels">
          <span>4 Å</span>
          <span>8 Å</span>
          <span>12 Å</span>
        </div>
      </div>

      <div className="graph-main-metrics">
        <article className="graph-primary-metric">
          <span>GRAPH NODES</span>
          <strong>{Number(graph.num_nodes).toLocaleString()}</strong>
          <p>One node per C-alpha residue</p>
        </article>

        <article className="graph-primary-metric">
          <span>GRAPH EDGES</span>
          <strong>
            {Number(graph.undirected_edges).toLocaleString()}
          </strong>
          <p>Unique spatial interactions</p>
        </article>

        <article className="graph-primary-metric">
          <span>DISTANCE CUTOFF</span>
          <strong>{Number(graph.cutoff ?? cutoff).toFixed(1)} Å</strong>
          <p>Maximum C-alpha interaction distance</p>
        </article>
      </div>

      <div className="graph-visualization-card">
        <div className="graph-visualization-heading">
          <div>
            <h4>3D Residue Interaction Network</h4>
            <p>Actual C-alpha coordinates from the uploaded PDB structure</p>
          </div>
          <button
            type="button"
            className="graph-reset-button"
            onClick={resetView}
          >
            Reset view
          </button>
        </div>

        <div className="graph-3d-canvas" ref={containerRef} />

        <div className="graph-legend">
          <span>
            <i className="legend-node" />
            Residue node
          </span>
          <span>
            <i className="legend-edge" />
            Spatial interaction
          </span>
          <span className="graph-interaction-hint">
            Drag to rotate · Scroll to zoom
          </span>
        </div>
      </div>

      <div className="graph-secondary-metrics">
        <article>
          <span>DIRECTED EDGES</span>
          <strong>{Number(graph.directed_edges).toLocaleString()}</strong>
        </article>
        <article>
          <span>AVERAGE DEGREE</span>
          <strong>{Number(graph.average_degree).toFixed(2)}</strong>
        </article>
        <article>
          <span>MINIMUM DEGREE</span>
          <strong>{graph.minimum_degree}</strong>
        </article>
        <article>
          <span>MAXIMUM DEGREE</span>
          <strong>{graph.maximum_degree}</strong>
        </article>
      </div>

      <div className="graph-data-section">
        <details
          open={showNodes}
          onToggle={(event) => setShowNodes(event.currentTarget.open)}
        >
          <summary>
            <span>View graph node data</span>
            <span className="graph-data-count">
              {nodes.length.toLocaleString()} nodes
            </span>
          </summary>

          <div className="graph-table-wrapper">
            <table className="graph-data-table">
              <thead>
                <tr>
                  <th>Node ID</th>
                  <th>Residue</th>
                  <th>PDB Position</th>
                  <th>X (Å)</th>
                  <th>Y (Å)</th>
                  <th>Z (Å)</th>
                </tr>
              </thead>
              <tbody>
                {nodes.map((node) => (
                  <tr key={node.id}>
                    <td>{node.id}</td>
                    <td>{node.residue}</td>
                    <td>{node.pdb_number}</td>
                    <td>{Number(node.x).toFixed(3)}</td>
                    <td>{Number(node.y).toFixed(3)}</td>
                    <td>{Number(node.z).toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>

        <details
          open={showEdges}
          onToggle={(event) => setShowEdges(event.currentTarget.open)}
        >
          <summary>
            <span>View graph edge data</span>
            <span className="graph-data-count">
              {edges.length.toLocaleString()} edges
            </span>
          </summary>

          <div className="graph-table-wrapper">
            <table className="graph-data-table">
              <thead>
                <tr>
                  <th>Source Node</th>
                  <th>Target Node</th>
                  <th>Distance (Å)</th>
                </tr>
              </thead>
              <tbody>
                {edges.map((edge, index) => (
                  <tr key={`${edge.source}-${edge.target}-${index}`}>
                    <td>{edge.source}</td>
                    <td>{edge.target}</td>
                    <td>{Number(edge.distance).toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>

      {loading && (
        <p className="graph-loading-note">
          Updating graph for the selected cutoff...
        </p>
      )}

      {error && <p className="graph-error">{error}</p>}

      <div className="graph-science-note">
        <strong>Graph construction methodology</strong>
        <p>
          Each node represents one residue using its C-alpha coordinates
          from the uploaded PDB structure. An undirected edge is created
          between two residues when their C-alpha distance is less than
          or equal to the selected cutoff.
        </p>
        <p>
          This adjustable graph is used for structural visualization.
          ProteinSolver's sequence-design pipeline retains its original
          12 Å interaction graph.
        </p>
      </div>
    </section>
  )
}

