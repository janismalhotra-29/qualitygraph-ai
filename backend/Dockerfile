FROM python:3.12-slim

WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app
COPY data/demo_images ./data/demo_images
COPY data/surface_defect_rf.joblib ./data/surface_defect_rf.joblib
COPY data/neu_det_yolov8n.onnx ./data/neu_det_yolov8n.onnx
COPY data/neu_det_model_meta.json ./data/neu_det_model_meta.json
RUN mkdir -p /app/data/uploads

EXPOSE 8080
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8080}"]
