type ModelLogMeta = {
  provider: string;
  operation: string;
  model?: string;
};

const MAX_LOG_LENGTH = 2000;

function safeSerialize(payload: unknown) {
  try {
    const text = JSON.stringify(payload);
    if (text.length <= MAX_LOG_LENGTH) {
      return text;
    }

    return `${text.slice(0, MAX_LOG_LENGTH)}...<truncated>`;
  } catch {
    return "<unserializable payload>";
  }
}

export function logModelResponse(meta: ModelLogMeta, payload: unknown) {
  console.info(
    `[model-response] provider=${meta.provider} operation=${meta.operation} model=${meta.model ?? ""} payload=${safeSerialize(payload)}`,
  );
}
