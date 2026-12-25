FROM python:3.12-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
COPY pyproject.toml infrastructure/constraints.txt ./
RUN python -c "import tomllib; p=tomllib.load(open('pyproject.toml','rb'))['project']; print(*p['dependencies'],*p['optional-dependencies']['forecast'],sep='\\n')" > requirements.txt && pip install --no-cache-dir -c constraints.txt -r requirements.txt && pip check
COPY src ./src
ENV PYTHONPATH=/app/src SKENALOKA_BOOST=1
COPY data/sample ./data/sample
COPY data/catalog ./data/catalog
COPY data/models ./data/models
EXPOSE 8810
CMD ["python", "-m", "uvicorn", "--factory", "skenaloka_warehouse.api.main:create_app", "--host", "0.0.0.0", "--port", "8810"]
