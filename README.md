# Has the EV industry caught up to Tesla?

Interactive D3 graphic of every EPA-rated electric vehicle trim, 2012–2026.

## Run it locally

The page loads a CSV, so it has to be served (opening `index.html` directly won't load the data).

```bash
cd <this folder>
python3 -m http.server 8000
```

Then open http://localhost:8000 in a browser.

## Files

- `index.html` – page layout and controls
- `style.css` – styling
- `main.js` – D3 chart code
- `data/ev_clean.csv` – cleaned EV data (1,424 trims)
- `clean_data.py` – script that builds `ev_clean.csv` from the EPA file:
  `python3 clean_data.py vehicles.csv data/ev_clean.csv`

## Data

U.S. EPA / DOE, fueleconomy.gov vehicle data: https://www.fueleconomy.gov/feg/download.shtml
