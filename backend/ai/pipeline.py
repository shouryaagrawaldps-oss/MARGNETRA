try:
    from .vehicle_detector import VehicleDetector
except Exception:
    VehicleDetector = None

try:
    from .pothole_detector import PotholeDetector
except Exception:
    PotholeDetector = None

try:
    from .road_damage_detector import RoadDamageDetector
except Exception:
    RoadDamageDetector = None

try:
    from .anpr_detector import ANPRDetector
except Exception:
    ANPRDetector = None


def _init_detector(name: str, detector_cls):
    """Initialize a detector, returning None with a warning if weights or deps are missing."""
    if detector_cls is None:
        print(f"[AI Pipeline] {name} disabled (module unavailable)")
        return None
    try:
        return detector_cls()
    except FileNotFoundError as exc:
        print(f"[AI Pipeline] {name} disabled (weights missing: {exc})")
        return None
    except Exception as exc:
        print(f"[AI Pipeline] {name} disabled ({exc})")
        return None


class TransportAIPipeline:

    def __init__(self):

        print("=" * 60)
        print("Initializing Transport AI Pipeline")
        print("=" * 60)

        self.vehicle_detector = _init_detector("VehicleDetector", VehicleDetector)
        self.pothole_detector = _init_detector("PotholeDetector", PotholeDetector)
        self.road_damage_detector = _init_detector("RoadDamageDetector", RoadDamageDetector)
        self.anpr_detector = _init_detector("ANPRDetector", ANPRDetector)

        active = [
            name
            for name, det in [
                ("vehicle", self.vehicle_detector),
                ("pothole", self.pothole_detector),
                ("road_damage", self.road_damage_detector),
                ("anpr", self.anpr_detector),
            ]
            if det is not None
        ]
        print("=" * 60)
        print(f"AI Pipeline ready (active detectors: {active or 'none'})")
        print("=" * 60)

    def process_frame(self, frame, frame_number):

        # Vehicle detection + ByteTrack
        vehicles = self.vehicle_detector.detect(frame) if self.vehicle_detector else []

        # Pothole detection
        potholes = self.pothole_detector.detect(frame) if self.pothole_detector else []

        # Road damage detection
        road_damage = self.road_damage_detector.detect(frame) if self.road_damage_detector else []

        # ANPR detection + ByteTrack + EasyOCR
        anpr = self.anpr_detector.detect(
            frame,
            frame_number
        ) if self.anpr_detector else []

        return {
            "vehicles": vehicles,
            "potholes": potholes,
            "road_damage": road_damage,
            "anpr": anpr
        }