export type TelemetryChannel = {
  name: string;
  type: number;
  offset: number;
  count: number;
  unit: string;
};

export type IBTMetadata = {
  fileName: string;
  fileSizeMB: number;
  version: number;
  tickRate: number;
  variableCount: number;
  recordSize: number;
  recordCount: number;
  reportedRecordCount: number;
  dataOffset: number;
  durationSeconds: number;
  channels: TelemetryChannel[];
};

const HEADER_SIZE = 144;
const VARIABLE_HEADER_SIZE = 144;

function readString(bytes: Uint8Array, offset: number, length: number): string {
  const field = bytes.subarray(offset, offset + length);
  const end = field.indexOf(0);

  return new TextDecoder()
    .decode(end === -1 ? field : field.subarray(0, end))
    .trim();
}

export async function readIBTMetadata(file: File): Promise<IBTMetadata> {
  if (!file.name.toLowerCase().endsWith(".ibt")) {
    throw new Error("Please select an iRacing .ibt file.");
  }

  if (file.size < HEADER_SIZE) {
    throw new Error("The telemetry file is incomplete.");
  }

  // Read only the file header.
  const headerBuffer = await file.slice(0, HEADER_SIZE).arrayBuffer();

  const header = new DataView(headerBuffer);

  const version = header.getInt32(0, true);
  const tickRate = header.getInt32(8, true);

  const sessionInfoLength = header.getInt32(16, true);
  const sessionInfoOffset = header.getInt32(20, true);

  const variableCount = header.getInt32(24, true);
  const variableHeaderOffset = header.getInt32(28, true);

  const recordSize = header.getInt32(36, true);
  const dataOffset = header.getInt32(52, true);

  const reportedRecordCount = header.getInt32(140, true);

  if (version !== 2) {
    throw new Error("Unsupported iRacing telemetry format.");
  }

  if (
    tickRate <= 0 ||
    variableCount <= 0 ||
    variableCount > 10000 ||
    recordSize <= 0 ||
    sessionInfoLength < 0 ||
    sessionInfoOffset < 0 ||
    variableHeaderOffset < HEADER_SIZE ||
    reportedRecordCount < 0
  ) {
    throw new Error("Invalid telemetry header.");
  }

  const variableHeaderEnd =
    variableHeaderOffset + variableCount * VARIABLE_HEADER_SIZE;

  if (
    variableHeaderEnd > file.size ||
    sessionInfoOffset + sessionInfoLength > file.size ||
    dataOffset < variableHeaderEnd ||
    dataOffset < sessionInfoOffset + sessionInfoLength ||
    dataOffset > file.size
  ) {
    throw new Error("Invalid telemetry file offsets.");
  }

  // Read the variable definitions separately.
  const variableBuffer = await file
    .slice(variableHeaderOffset, variableHeaderEnd)
    .arrayBuffer();

  const variableView = new DataView(variableBuffer);
  const variableBytes = new Uint8Array(variableBuffer);

  const channels: TelemetryChannel[] = [];
  const typeSizes = [1, 1, 4, 4, 4, 8];

  for (let i = 0; i < variableCount; i++) {
    const base = i * VARIABLE_HEADER_SIZE;

    const type = variableView.getInt32(base, true);
    const offset = variableView.getInt32(base + 4, true);
    const count = variableView.getInt32(base + 8, true);

    const name = readString(variableBytes, base + 16, 32);
    const unit = readString(variableBytes, base + 112, 32);

    if (
      type < 0 ||
      type >= typeSizes.length ||
      offset < 0 ||
      count <= 0 ||
      offset + count * typeSizes[type] > recordSize
    ) {
      throw new Error(`Invalid telemetry channel: ${name}`);
    }

    channels.push({
      name,
      type,
      offset,
      count,
      unit,
    });
  }

  const recordCount = Math.floor((file.size - dataOffset) / recordSize);

  return {
    fileName: file.name,
    fileSizeMB: file.size / (1024 * 1024),
    version,
    tickRate,
    variableCount,
    recordSize,
    recordCount,
    reportedRecordCount,
    dataOffset,
    durationSeconds: recordCount / tickRate,
    channels,
  };
}
