
import sys
import tempfile
import time
from pathlib import Path

import torch
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from kmbio import PDB

PROJECT_ROOT = Path(__file__).resolve().parents[1]
PROTEINSOLVER_ROOT = PROJECT_ROOT / "proteinsolver"

sys.path.insert(0, str(PROTEINSOLVER_ROOT))

MODEL_DIR = (
    PROTEINSOLVER_ROOT
    / "notebooks"
    / "protein_train"
    / "191f05de"
)

STATE_FILE = MODEL_DIR / "e53-s1952148-d93703104.state"

sys.path.insert(0, str(MODEL_DIR))

import proteinsolver
import model
from proteinsolver.utils.protein_design import design_sequence
from proteinsolver.utils.protein_sequence import AMINO_ACIDS


NUM_CANDIDATES = int(__import__("os").environ.get("NUM_CANDIDATES", "3"))
TEMPERATURE = 3.0

app = FastAPI(
    title="ProteinSolver API",
    description="AI-assisted inverse protein design using pretrained ProteinSolver.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        origin.strip()
        for origin in (
            "http://localhost:5173,http://localhost:5174,"
            + __import__("os").environ.get("FRONTEND_URL", "")
        ).split(",")
        if origin.strip()
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

print("Loading pretrained ProteinSolver model...", flush=True)

net = model.Net(
    x_input_size=21,
    adj_input_size=2,
    hidden_size=128,
    output_size=20,
)

state = torch.load(STATE_FILE, map_location="cpu")
net.load_state_dict(state)
net.eval()

print("Pretrained ProteinSolver model loaded successfully.", flush=True)


@app.get("/")
def root():
    return {
        "message": "ProteinSolver API is running",
        "status": "ok",
    }


@app.get("/health")
def health():
    return {
        "status": "healthy",
        "model": "ProteinSolver pretrained model",
    }
@app.get("/predicted-structure/{candidate}")
def get_predicted_structure(candidate: str):
    """Return an existing predicted protein structure."""

    allowed_candidates = {
        "candidate_1",
        "candidate_2",
    }

    if candidate not in allowed_candidates:
        raise HTTPException(
            status_code=404,
            detail="Predicted structure not found.",
        )

    pdb_path = (
        PROTEINSOLVER_ROOT
        / "data"
        / "outputs"
        / "esmfold"
        / f"{candidate}.pdb"
    )

    if not pdb_path.is_file():
        raise HTTPException(
            status_code=404,
            detail=f"{candidate} PDB file does not exist.",
        )

    return FileResponse(
        path=pdb_path,
        media_type="chemical/x-pdb",
        filename=f"{candidate}.pdb",
    )


@app.post("/graph")
async def construct_visual_graph(
    file: UploadFile = File(...),
    cutoff: float = 8.0,
):
    """Build a visual C-alpha contact graph without running sequence design."""

    if not file.filename or not file.filename.lower().endswith(".pdb"):
        raise HTTPException(status_code=400, detail="Please upload a PDB file.")

    if cutoff < 3.0 or cutoff > 15.0:
        raise HTTPException(
            status_code=400,
            detail="Distance cutoff must be between 3 and 15 Angstroms.",
        )

    contents = await file.read()
    if not contents:
        raise HTTPException(status_code=400, detail="Uploaded PDB file is empty.")

    temp_path = None

    try:
        import math

        with tempfile.NamedTemporaryFile(suffix=".pdb", delete=False) as temp_file:
            temp_file.write(contents)
            temp_path = Path(temp_file.name)

        structure = PDB.load(str(temp_path))
        if len(structure) == 0:
            raise HTTPException(status_code=400, detail="No structure found in PDB.")

        model_structure = structure[0]
        chain_ids = [chain.id for chain in model_structure]
        if "A" not in chain_ids:
            raise HTTPException(
                status_code=400,
                detail=f"Chain A not found. Available chains: {chain_ids}",
            )

        chain_structure = PDB.Structure(
            Path(file.filename).stem,
            model_structure.extract("A"),
        )

        domain, _ = proteinsolver.utils.get_interaction_dataset_wdistances(
            chain_structure, 0, "A", r_cutoff=12
        )

        df = domain.to_dataframe()
        ca_df = df[df["atom_name"] == "CA"].copy()
        ca_df = ca_df.sort_values("residue_idx").drop_duplicates(
            subset=["residue_idx"], keep="first"
        )

        nodes = []
        for _, row in ca_df.iterrows():
            residue_index = int(row["residue_idx"])
            pdb_number = str(row["residue_id_1"]).strip()
            insertion_code = str(row["residue_id_2"]).strip()

            nodes.append({
                "id": residue_index,
                "residue": str(row["residue_resname"]).strip(),
                "pdb_number": pdb_number + insertion_code,
                "x": float(row["atom_x"]),
                "y": float(row["atom_y"]),
                "z": float(row["atom_z"]),
            })

        if not nodes:
            raise HTTPException(
                status_code=400,
                detail="No C-alpha atoms were found in chain A.",
            )

        edges = []
        cutoff_squared = cutoff * cutoff

        for i in range(len(nodes)):
            a = nodes[i]
            for j in range(i + 1, len(nodes)):
                b = nodes[j]
                dx = a["x"] - b["x"]
                dy = a["y"] - b["y"]
                dz = a["z"] - b["z"]
                distance_squared = dx * dx + dy * dy + dz * dz

                if distance_squared <= cutoff_squared:
                    edges.append({
                        "source": a["id"],
                        "target": b["id"],
                        "distance": round(math.sqrt(distance_squared), 3),
                    })

        degrees = {node["id"]: 0 for node in nodes}
        for edge in edges:
            degrees[edge["source"]] += 1
            degrees[edge["target"]] += 1

        degree_values = list(degrees.values())
        node_count = len(nodes)
        edge_count = len(edges)

        return {
            "status": "success",
            "input_file": file.filename,
            "chain": "A",
            "cutoff": cutoff,
            "num_nodes": node_count,
            "undirected_edges": edge_count,
            "directed_edges": edge_count * 2,
            "average_degree": round(sum(degree_values) / node_count, 2),
            "minimum_degree": min(degree_values),
            "maximum_degree": max(degree_values),
            "nodes": nodes,
            "edges": edges,
        }

    except HTTPException:
        raise
    except Exception as exc:
        print(f"Graph construction error: {exc}", flush=True)
        raise HTTPException(
            status_code=500,
            detail=f"Graph construction failed: {str(exc)}",
        )
    finally:
        if temp_path is not None and temp_path.exists():
            temp_path.unlink()


@app.post("/design")
async def design_protein(file: UploadFile = File(...)):

    if not file.filename:
        raise HTTPException(status_code=400, detail="No file selected.")

    if not file.filename.lower().endswith(".pdb"):
        raise HTTPException(
            status_code=400,
            detail="Please upload a PDB file.",
        )

    contents = await file.read()

    if not contents:
        raise HTTPException(
            status_code=400,
            detail="Uploaded PDB file is empty.",
        )

    temp_path = None
    request_start = time.time()

    try:
        print("Starting protein design request...", flush=True)

        with tempfile.NamedTemporaryFile(
            suffix=".pdb",
            delete=False,
        ) as temp_file:
            temp_file.write(contents)
            temp_path = Path(temp_file.name)

        print("Reading uploaded PDB structure...", flush=True)

        structure = PDB.load(str(temp_path))

        if len(structure) == 0:
            raise HTTPException(
                status_code=400,
                detail="The uploaded PDB contains no structures.",
            )

        model_structure = structure[0]
        chain_ids = [chain.id for chain in model_structure]

        if "A" not in chain_ids:
            raise HTTPException(
                status_code=400,
                detail=f"Chain A not found. Available chains: {chain_ids}",
            )

        chain_structure = PDB.Structure(
            Path(file.filename).stem,
            model_structure.extract("A"),
        )

        print("Extracting sequence and interaction graph...", flush=True)

        pdata = proteinsolver.utils.extract_seq_and_adj(
            chain_structure,
            "A",
        )

        data = proteinsolver.datasets.protein.row_to_data(pdata)
        data = proteinsolver.datasets.protein.transform_edge_attr(data)

        # Calculate actual residue interaction graph statistics.
        num_nodes = int(data.x.size(0))
        edge_pairs = data.edge_index.t().tolist()

        unique_undirected_edges = {
            (min(int(src), int(dst)), max(int(src), int(dst)))
            for src, dst in edge_pairs
            if src != dst
        }

        degrees = torch.bincount(
            data.edge_index[0],
            minlength=num_nodes,
        )

        graph_stats = {
            "num_nodes": num_nodes,
            "directed_edges": len(edge_pairs),
            "undirected_edges": len(unique_undirected_edges),
            "self_loops": sum(
                1 for src, dst in edge_pairs if src == dst
            ),
            "average_degree": round(
                degrees.float().mean().item(), 2
            ),
            "minimum_degree": int(degrees.min().item()),
            "maximum_degree": int(degrees.max().item()),
        }

        # Return a manageable sample of actual undirected graph edges.
        sorted_edges = sorted(unique_undirected_edges)
        max_visualization_edges = 700
        edge_stride = max(
            1,
            (len(sorted_edges) + max_visualization_edges - 1)
            // max_visualization_edges,
        )

        graph_stats["visualization_edges"] = [
            {"source": src, "target": dst}
            for src, dst in sorted_edges[::edge_stride][:max_visualization_edges]
        ]

        graph_stats["visualization_edge_count"] = len(
            graph_stats["visualization_edges"]
        )

        data.batch = torch.zeros(
            data.x.size(0),
            dtype=torch.long,
        )

        # Mask all residues for inverse protein design.
        data.x = torch.full_like(data.x, 20)

        print(
            f"Graph ready: {data.x.size(0)} residues. "
            f"Generating {NUM_CANDIDATES} candidates...",
            flush=True,
        )

        results = []
        generation_start = time.time()

        with torch.no_grad():
            for i in range(NUM_CANDIDATES):

                candidate_start = time.time()

                print(
                    f"Generating candidate {i + 1}/{NUM_CANDIDATES}...",
                    flush=True,
                )

                torch.manual_seed(5000 + i)

                designed, probabilities = design_sequence(
                    net,
                    data,
                    random_position=True,
                    value_selection_strategy="multinomial",
                    num_categories=20,
                    temperature=TEMPERATURE,
                )

                sequence = "".join(
                    AMINO_ACIDS[int(x)]
                    for x in designed.cpu().tolist()
                )

                log_probs = torch.log(
                    probabilities.clamp(min=1e-10)
                )

                results.append({
                    "sequence": sequence,
                    "mean_log_probability": log_probs.mean().item(),
                    "total_log_probability": log_probs.sum().item(),
                })

                print(
                    f"Candidate {i + 1} completed in "
                    f"{time.time() - candidate_start:.2f} seconds.",
                    flush=True,
                )

        print(
            f"Candidate generation completed in "
            f"{time.time() - generation_start:.2f} seconds.",
            flush=True,
        )

        # Remove duplicate sequences.
        unique = {}

        for result in results:
            unique[result["sequence"]] = result

        results = list(unique.values())

        # Highest mean log-probability first.
        results.sort(
            key=lambda item: item["mean_log_probability"],
            reverse=True,
        )

        for rank, result in enumerate(results, start=1):
            result["rank"] = rank

        if not results:
            raise HTTPException(
                status_code=500,
                detail="No candidate sequences were generated.",
            )

        best_sequence = results[0]["sequence"]

        fasta = ""

        for result in results:
            fasta += (
                f">ProteinSolver_{Path(file.filename).stem}"
                f"_rank_{result['rank']}"
                f"_score_{result['mean_log_probability']:.9f}\n"
                f"{result['sequence']}\n"
            )

        print(
            f"Design request completed in "
            f"{time.time() - request_start:.2f} seconds.",
            flush=True,
        )

        return {
            "status": "success",
            "input_file": file.filename,
            "chain": "A",
            "original_length": len(pdata.sequence),
            "designed_length": len(best_sequence),
            "sequence": best_sequence,
            "fasta": fasta,
            "candidate_count": len(results),
            "temperature": TEMPERATURE,
            "graph": graph_stats,
            "candidates": results,
        }

    except HTTPException:
        raise

    except Exception as exc:
        print(f"Protein design error: {exc}", flush=True)

        raise HTTPException(
            status_code=500,
            detail=f"Protein design failed: {str(exc)}",
        )

    finally:
        if temp_path is not None and temp_path.exists():
            temp_path.unlink()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "backend.main:app",
        host="0.0.0.0",
        port=8000,
        reload=False,
    )
