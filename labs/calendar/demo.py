from datetime import datetime, timedelta
from dateutil import tz
from orchestration.policy import SchedulingPolicy
from orchestration.rules import filter_conflicts, generate_candidate_slots


def schedule(duration, notice, calendar, weekday):
    if not 15 <= duration <= 120 or not 0 <= notice <= 8:
        raise ValueError("Duration or notice is out of range")
    if calendar not in ("standard", "clear") or weekday not in ("weekday", "weekend"):
        raise ValueError("Unknown calendar or day")
    zone = "America/Chicago"
    start = datetime(2026, 12, 14 if weekday == "weekday" else 19, 9, tzinfo=tz.gettz(zone))
    end = start.replace(hour=17)
    policy = SchedulingPolicy(zone, 9, 17, 12, 13, notice, duration, 30, 3)
    blocks = [(start, start.replace(hour=10)), (start.replace(hour=13), start.replace(hour=14, minute=30))]
    candidates = generate_candidate_slots(start, start, end, policy)
    eligible = {slot[0] for slot in candidates}
    kept, _ = filter_conflicts(candidates, blocks if calendar == "standard" else [])
    available = {slot[0] for slot in kept}
    trace = []
    for step in range(16):
        cursor = start + timedelta(minutes=30 * step)
        if cursor in available:
            reason = "Available"
        elif cursor in eligible:
            reason = "Overlaps a busy block"
        elif cursor.weekday() >= 5:
            reason = "Weekend"
        elif cursor.hour == 12:
            reason = "Lunch window"
            if cursor < start + timedelta(hours=notice):
                reason += " and Below minimum notice"
        else:
            reason = "Below minimum notice"
        trace.append([cursor.strftime("%H:%M"), reason])
    return {"first": kept[0][0].strftime("%H:%M") if kept else None, "trace": trace}

