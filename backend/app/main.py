from fastapi import FastAPI

app = FastAPI(
    title="ExpiryBox API",
    description="Expiry and reminder management API",
    version="0.1.0",
)


@app.get("/")
def root():
    return {
        "message": "ExpiryBox API is running",
        "version": "0.1.0",
    }


@app.get("/api/health")
def health_check():
    return {
        "status": "healthy"
    }