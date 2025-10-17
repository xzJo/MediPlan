import os
import requests

# Load runId from environment variable or hardcode it
run_id = os.getenv('RUN_ID', 'seeded_run_id_placeholder')  # Replace 'seeded_run_id_placeholder' with actual seeded runId if known

# Assuming the solver is running on localhost:8000
url = 'http://localhost:8001/internal/solve'

try:
    response = requests.post(url, json={'runId': run_id})
    response.raise_for_status()  # Raise an error for bad status codes
    print("Response:", response.json())
except requests.exceptions.RequestException as e:
    print("Error:", str(e))