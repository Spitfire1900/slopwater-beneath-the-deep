FROM python:3.11-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg libgomp1 && pip install --no-cache-dir piper-tts numpy faster-whisper
RUN python -c "from faster_whisper import WhisperModel; WhisperModel('base.en',device='cpu',compute_type='int8')"
