"""
Clean the EPA fuel economy data (fueleconomy.gov vehicles.csv) into a small
EV-only file for the D3 graphic.

Usage:  python clean_data.py path/to/vehicles.csv data/ev_clean.csv
"""
import sys
import pandas as pd

src, out = sys.argv[1], sys.argv[2]
df = pd.read_csv(src, low_memory=False)
log = [f"Raw rows: {len(df)}"]

# 1. Keep all-electric vehicles only (drops gas, hybrids, plug-in hybrids, fuel cell)
ev = df[df["atvType"] == "EV"].copy()
log.append(f"After keeping atvType == 'EV': {len(ev)}")

# 2. Keep model years 2012-2026
#    Before 2012: only 1-7 EVs per year and no Teslas.
#    2027: partial model year (still being rated), so it would undercount.
ev = ev[(ev["year"] >= 2012) & (ev["year"] <= 2026)]
log.append(f"After keeping 2012-2026: {len(ev)}")

# 3. Group EPA's ~20 vehicle classes into 4 simple ones for comparison
def class_group(v):
    v = v.lower()
    if "pickup" in v:
        return "Truck"
    if "sport utility" in v or "minivan" in v or "special purpose" in v:
        return "SUV/Van"
    if "car" in v or "wagon" in v or "two seater" in v:
        return "Car"
    return "Other"

ev["classGroup"] = ev["VClass"].apply(class_group)

# 4. Flag Tesla
ev["isTesla"] = ev["make"].eq("Tesla")

# 5. Keep only the columns the graphic needs, with readable names
ev = ev.rename(columns={
    "range": "rangeMi",        # EPA combined range, miles
    "comb08": "mpge",          # combined MPGe (higher = more efficient)
    "city08": "mpgeCity",
    "highway08": "mpgeHwy",
    "combE": "kwhPer100mi",    # combined kWh/100 mi (lower = more efficient)
    "fuelCost08": "annualCost" # EPA est. annual energy cost, USD
})
cols = ["id", "year", "make", "model", "baseModel", "VClass", "classGroup",
        "drive", "isTesla", "rangeMi", "mpge", "mpgeCity", "mpgeHwy",
        "kwhPer100mi", "annualCost"]
ev = ev[cols].sort_values(["year", "make", "model"])

# 6. Sanity checks
assert ev["rangeMi"].gt(0).all(), "found zero range"
assert ev["mpge"].gt(0).all(), "found zero MPGe"
assert ev["id"].is_unique

ev.to_csv(out, index=False)
log.append(f"Final rows written: {len(ev)}  (Tesla: {ev['isTesla'].sum()})")
log.append(f"Class groups: {ev['classGroup'].value_counts().to_dict()}")
print("\n".join(log))
