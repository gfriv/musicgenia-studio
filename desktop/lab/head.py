"""Small regularized predictors in the space of the frozen audio encoder."""
from pathlib import Path
import json
import numpy as np

HOME = Path(__file__).parent
HEAD = HOME / "continuation.npz"


def unit(x):
    return x / np.maximum(np.linalg.norm(x, axis=-1, keepdims=True), 1e-7)


def latent(raw, params, key):
    return unit(raw - params[key + "_center"])


def features(prev, image, motion, params):
    # Actual comparison always takes place in Audio-JEPA space.
    # Visual features reach this space ONLY through the fitted cross-modal map.
    a = latent(prev, params, "audio")
    if image is None:
        return a
    change = (np.log1p(100 * motion) - params["mean_change"]) / params["std_change"]
    return np.concatenate([a * .65, latent(image, params, "image"),
                           .45 * np.clip(change[..., None], -2.5, 2.5)], axis=-1)


def predict(prev, image, motion, params):
    kind = "a" if image is None else "av"
    x = features(prev, image, motion, params)
    return unit((x @ params[kind + "_design"].T) @ params[kind + "_dual"])


def continuity(audio, video=None, motion=None, model=HEAD):
    """Compare the predicted next latent vector with the candidate's actual next one."""
    with np.load(model, allow_pickle=False) as f:
        params = dict(f)
    target = latent(audio[:, 1:], params, "audio")
    a = audio[:, :-1]
    estimates = predict(a, None, None, params)
    sim = (target * estimates).sum(-1)
    if video is not None:
        images = np.broadcast_to(video[1:], a.shape[:2] + (video.shape[-1],))
        mv = np.broadcast_to(motion[1:], a.shape[:2])
        cross = (target * predict(a, images, mv, params)).sum(-1)
        sim = .8 * cross + .2 * sim
    # A small direct continuity term protects against an out-of-distribution predictor.
    neighbor = (unit(audio[:, 1:]) * unit(a)).sum(-1)
    value = .8 * sim + .2 * neighbor
    return np.clip(.5 + .5 * value.mean(axis=1), 0., 1.)


def fit(tmp, train, test, bars, seed):
    """Fit dual linear ridge with a fixed penalty. No demo IO or labels are used."""
    a = np.load(tmp/'a.npy', allow_pickle=False).reshape(train + test, bars, -1)
    v = np.load(tmp/'v.npy', allow_pickle=False).reshape(train + test, bars, -1)
    with np.load(tmp/'labels.npz', allow_pickle=False) as data:
        delta = data["delta"].reshape(train+test, bars)
    d0 = np.log1p(100 * delta[:train])
    model = {"audio_center": a[:train].mean(axis=(0, 1)),
             "image_center": v[:train].mean(axis=(0, 1)),
             "mean_change": d0.mean(), "std_change": max(d0.std(), .01)}
    y = latent(a[:train, 1:], model, "audio").reshape(-1, a.shape[-1])
    metrics = {"seed": seed, "train_sequences": train, "test_sequences": test,
               "training_pairs": len(y), "test_pairs": test * (bars-1),
               "ridge": .35, "source": "synthetic-only, sequence-level split"}
    for mode in ("a", "av"):
        x = features(a[:, :-1], v[:, 1:] if mode == "av" else None, delta[:, 1:], model)
        design = x[:train].reshape(len(y),-1)
        dual = np.linalg.solve(design@design.T + .35 * np.eye(len(y)), y)
        model[mode+"_design"] = design.astype("float32")
        model[mode+"_dual"] = dual.astype("float32")
        est = unit((x[train:] @ design.T) @ dual)
        true = latent(a[train:,1:], model, "audio")
        scores = np.stack([(est * np.roll(true, j, axis=0)).sum(-1) for j in (0,1,2)], axis=-1)
        metrics[mode] = {
            "mean_cosine_next": float(scores[...,0].mean()),
            "mean_cosine_distractors": float(scores[...,1:].mean()),
            "correct_among_three": int((scores[...,0] > scores[...,1:].max(-1)).sum()),
        }
        if mode == "av":
            # Test sensitivity without refitting. Preserve previous audio.
            wrong = predict(a[train:,:-1], np.roll(v[train:,1:], 1, 0),
                            np.roll(delta[train:,1:], 1, 0), model)
            metrics[mode]["mean_cosine_with_shuffled_video"] = float((wrong*true).sum(-1).mean())
            rm = features(a[train:, :-1], v[train:, 1:], delta[train:,1:], model)
            rm[...,768:-1] = 0.
            nov = unit((rm @ design.T) @ dual)
            metrics[mode]["mean_cosine_without_visual_embeddings"] = float((nov*true).sum(-1).mean())
    np.savez_compressed(HEAD, **model)
    (HOME/"evaluation.json").write_text(json.dumps(metrics,indent=2),encoding="utf-8")
    print(json.dumps(metrics,indent=2))
