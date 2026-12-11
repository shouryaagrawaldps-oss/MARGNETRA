from pathlib import Path

import torch
from ultralytics import YOLO


DEFAULT_VEHICLE_MODEL = "yolov8n.pt"


def _resolve_vehicle_model() -> Path:
    """Return custom vehicle.pt if present, otherwise a local/auto-downloaded yolov8n.pt path."""
    project_root = Path(__file__).resolve().parents[2]
    candidates = [
        project_root / "backend" / "models" / "vehicle" / "vehicle.pt",
        project_root / "models" / "vehicle" / "vehicle.pt",
    ]
    for path in candidates:
        if path.exists():
            return path

    fallback_path = project_root / "backend" / "models" / "vehicle" / DEFAULT_VEHICLE_MODEL
    fallback_path.parent.mkdir(parents=True, exist_ok=True)
    if not fallback_path.exists():
        print(
            f"[VehicleDetector] Custom vehicle.pt not found; "
            f"auto-downloading fallback model {DEFAULT_VEHICLE_MODEL} to {fallback_path}"
        )
    return fallback_path


class VehicleDetector:

    def __init__(self):

        model_path = _resolve_vehicle_model()
        self.device = 0 if torch.cuda.is_available() else "cpu"

        print(f"Loading vehicle model: {model_path} (device={self.device})")

        self.model = YOLO(str(model_path))

    def detect(self, frame):

        results = self.model.track(
            source=frame,
            persist=True,
            tracker="bytetrack.yaml",
            device=self.device,
            conf=0.25,
            verbose=False
        )

        detections = []

        for result in results:

            if result.boxes is None:
                continue

            boxes = (
                result.boxes.xyxy
                .int()
                .cpu()
                .tolist()
            )

            confidences = (
                result.boxes.conf
                .cpu()
                .tolist()
            )

            classes = (
                result.boxes.cls
                .int()
                .cpu()
                .tolist()
            )

            # ByteTrack IDs
            if result.boxes.id is not None:

                track_ids = (
                    result.boxes.id
                    .int()
                    .cpu()
                    .tolist()
                )

            else:

                track_ids = [
                    None
                ] * len(boxes)

            for box, confidence, class_id, track_id in zip(
                boxes,
                confidences,
                classes,
                track_ids
            ):

                detection = {
                    "track_id": (
                        int(track_id)
                        if track_id is not None
                        else None
                    ),

                    "class_id": int(class_id),

                    "class_name": self.model.names[
                        int(class_id)
                    ],

                    "confidence": float(
                        confidence
                    ),

                    "bbox": box
                }

                detections.append(
                    detection
                )

        return detections