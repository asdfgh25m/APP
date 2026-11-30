import type {
  BlePacketLogEntry,
  BleScanProfile,
  GattCharacteristicSummary,
  SensorTelemetrySnapshot,
} from '../types/weather';

// Standard Bluetooth SIG 16-bit Service & Characteristic UUIDs
export const BLE_SERVICES = {
  ENVIRONMENTAL_SENSING: 0x181a,
  BATTERY: 0x180f,
  DEVICE_INFO: 0x180a,
  NORDIC_UART: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
} as const;

export const BLE_CHARACTERISTICS = {
  TEMPERATURE: 0x2a6e,
  HUMIDITY: 0x2a6f,
  PRESSURE: 0x2a6d,
  RAINFALL: 0x2a78,
  DEW_POINT: 0x2a7b,
  TRUE_WIND_SPEED: 0x2a70,
  APPARENT_WIND_SPEED: 0x2a72,
  BATTERY_LEVEL: 0x2a19,
  NORDIC_UART_TX: '6e400003-b5a3-f393-e0a9-e50e24dcca9e',
} as const;

const KNOWN_LABELS: Record<string, string> = {
  '0000181a-0000-1000-8000-00805f9b34fb': 'Environmental Sensing (0x181A)',
  '0000180f-0000-1000-8000-00805f9b34fb': 'Battery Service (0x180F)',
  '0000180a-0000-1000-8000-00805f9b34fb': 'Device Information (0x180A)',
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e': 'Nordic UART Service',
  '00002a6e-0000-1000-8000-00805f9b34fb': 'Temperature (0x2A6E)',
  '00002a6f-0000-1000-8000-00805f9b34fb': 'Humidity (0x2A6F)',
  '00002a6d-0000-1000-8000-00805f9b34fb': 'Barometric Pressure (0x2A6D)',
  '00002a78-0000-1000-8000-00805f9b34fb': 'Rainfall (0x2A78)',
  '00002a7b-0000-1000-8000-00805f9b34fb': 'Dew Point (0x2A7B)',
  '00002a70-0000-1000-8000-00805f9b34fb': 'True Wind Speed (0x2A70)',
  '00002a72-0000-1000-8000-00805f9b34fb': 'Apparent Wind Speed (0x2A72)',
  '00002a19-0000-1000-8000-00805f9b34fb': 'Battery Level (0x2A19)',
  '6e400003-b5a3-f393-e0a9-e50e24dcca9e': 'Nordic UART TX Stream',
};

export function formatUuidLabel(uuid: string): string {
  const normalized = uuid.toLowerCase();
  return KNOWN_LABELS[normalized] || uuid;
}

export function dataViewToHex(view: DataView): string {
  const bytes: string[] = [];
  for (let i = 0; i < view.byteLength; i++) {
    bytes.push(view.getUint8(i).toString(16).padStart(2, '0').toUpperCase());
  }
  return bytes.join(' ');
}

export function checkWebBluetoothSupport(): {
  supported: boolean;
  reason?: string;
} {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { supported: false, reason: 'Browser environment required.' };
  }
  if (!window.isSecureContext) {
    return {
      supported: false,
      reason: 'Web Bluetooth requires a secure HTTPS or localhost origin.',
    };
  }
  if (!('bluetooth' in navigator) || !navigator.bluetooth) {
    return {
      supported: false,
      reason:
        'Web Bluetooth API is unavailable in this browser or restricted by the host frame policy. Use Chrome, Edge, or Android Chrome over HTTPS.',
    };
  }
  return { supported: true };
}

export interface DecodedGattPatch {
  patch: Partial<SensorTelemetrySnapshot>;
  display: string;
}

/**
 * Parses standard Bluetooth SIG Environmental Sensing characteristics
 * and Nordic UART JSON/CSV telemetry lines from a DataView payload.
 */
export function decodeGattCharacteristic(
  characteristicUuid: string,
  value: DataView
): DecodedGattPatch {
  const uuid = characteristicUuid.toLowerCase();
  const patch: Partial<SensorTelemetrySnapshot> = {};

  // 0x2A6E: Temperature (sint16, 0.01 deg C)
  if (uuid.startsWith('00002a6e') && value.byteLength >= 2) {
    const tempC = value.getInt16(0, true) / 100;
    patch.temperatureC = Number(tempC.toFixed(2));
    return { patch, display: `${patch.temperatureC.toFixed(1)} °C` };
  }

  // 0x2A6F: Humidity (uint16, 0.01 %)
  if (uuid.startsWith('00002a6f') && value.byteLength >= 2) {
    const humidity = value.getUint16(0, true) / 100;
    patch.humidityPct = Number(Math.min(100, Math.max(0, humidity)).toFixed(1));
    return { patch, display: `${patch.humidityPct.toFixed(1)} %` };
  }

  // 0x2A6D: Pressure (uint32, 0.1 Pa -> divide by 1000 for hPa)
  if (uuid.startsWith('00002a6d') && value.byteLength >= 4) {
    const hpa = value.getUint32(0, true) / 1000;
    patch.pressureHpa = Number(hpa.toFixed(2));
    return { patch, display: `${patch.pressureHpa.toFixed(1)} hPa` };
  }

  // 0x2A78: Rainfall (uint16, mm)
  if (uuid.startsWith('00002a78') && value.byteLength >= 2) {
    const rainfallMm = value.getUint16(0, true) / 10;
    patch.rainfallMm = Number(rainfallMm.toFixed(2));
    return { patch, display: `${patch.rainfallMm.toFixed(1)} mm` };
  }

  // 0x2A7B: Dew Point (sint8, 1 deg C)
  if (uuid.startsWith('00002a7b') && value.byteLength >= 1) {
    const dewPoint = value.getInt8(0);
    patch.dewPointC = dewPoint;
    return { patch, display: `${dewPoint.toFixed(1)} °C` };
  }

  // 0x2A70 / 0x2A72: Wind Speed (uint16, 0.01 m/s)
  if ((uuid.startsWith('00002a70') || uuid.startsWith('00002a72')) && value.byteLength >= 2) {
    const windMs = value.getUint16(0, true) / 100;
    patch.windSpeedMs = Number(windMs.toFixed(2));
    return { patch, display: `${patch.windSpeedMs.toFixed(1)} m/s` };
  }

  // 0x2A19: Battery Level (uint8, %)
  if (uuid.startsWith('00002a19') && value.byteLength >= 1) {
    const pct = value.getUint8(0);
    patch.batteryPct = pct;
    return { patch, display: `${pct} %` };
  }

  // Text / Nordic UART JSON or CSV payload
  const decoder = new TextDecoder('utf-8');
  const text = decoder.decode(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength)).trim();
  if (text) {
    patch.rawText = text;
    if (text.startsWith('{') && text.endsWith('}')) {
      try {
        const obj = JSON.parse(text) as Record<string, unknown>;
        if (typeof obj.temp === 'number' || typeof obj.temperature === 'number') {
          patch.temperatureC = Number(obj.temp ?? obj.temperature);
        }
        if (typeof obj.hum === 'number' || typeof obj.humidity === 'number') {
          patch.humidityPct = Number(obj.hum ?? obj.humidity);
        }
        if (typeof obj.pres === 'number' || typeof obj.pressure === 'number') {
          patch.pressureHpa = Number(obj.pres ?? obj.pressure);
        }
        if (typeof obj.rain === 'number' || typeof obj.rainfall === 'number') {
          patch.rainfallMm = Number(obj.rain ?? obj.rainfall);
        }
        if (typeof obj.wind === 'number') {
          patch.windSpeedMs = Number(obj.wind);
        }
        if (typeof obj.bat === 'number' || typeof obj.battery === 'number') {
          patch.batteryPct = Number(obj.bat ?? obj.battery);
        }
      } catch {
        // Fallback to key-value parsing below
      }
    } else {
      // Parse tokens like T:18.4,H:82,P:1008.2,R:0.6
      const pairs = text.split(/[,;\s]+/);
      for (const pair of pairs) {
        const [kRaw, vRaw] = pair.split(/[:=]/);
        if (!kRaw || !vRaw) continue;
        const k = kRaw.toLowerCase();
        const v = Number.parseFloat(vRaw);
        if (Number.isNaN(v)) continue;
        if (k === 't' || k === 'temp' || k === 'temperature') patch.temperatureC = v;
        if (k === 'h' || k === 'hum' || k === 'humidity') patch.humidityPct = v;
        if (k === 'p' || k === 'pres' || k === 'pressure') patch.pressureHpa = v;
        if (k === 'r' || k === 'rain' || k === 'rainfall') patch.rainfallMm = v;
        if (k === 'w' || k === 'wind') patch.windSpeedMs = v;
        if (k === 'b' || k === 'bat' || k === 'battery') patch.batteryPct = v;
      }
    }
    return { patch, display: text };
  }

  return { patch, display: dataViewToHex(value) };
}

/**
 * Generates real IEEE/Bluetooth SIG binary DataView buffers for virtual loopback testing
 * of the exact GATT decoding pipeline when physical BLE hardware is not nearby.
 */
export function buildVirtualEnvironmentalFrames(step: number, baselineTempC = 16.5): Array<{
  characteristicUuid: string;
  dataView: DataView;
}> {
  const wave = Math.sin(step * 0.45);
  const tempC = baselineTempC + wave * 0.35;
  const humidity = Math.min(99, Math.max(40, 79 + step * 0.8 + wave * 1.4));
  const pressureHpa = Math.max(992, 1011.2 - step * 0.18 + Math.cos(step * 0.3) * 0.25);
  const rainfallMm = step >= 3 ? Math.max(0, (step - 2) * 0.4 + Math.max(0, wave) * 0.6) : 0;

  const tempBuf = new ArrayBuffer(2);
  new DataView(tempBuf).setInt16(0, Math.round(tempC * 100), true);

  const humBuf = new ArrayBuffer(2);
  new DataView(humBuf).setUint16(0, Math.round(humidity * 100), true);

  const presBuf = new ArrayBuffer(4);
  new DataView(presBuf).setUint32(0, Math.round(pressureHpa * 1000), true);

  const rainBuf = new ArrayBuffer(2);
  new DataView(rainBuf).setUint16(0, Math.round(rainfallMm * 10), true);

  return [
    { characteristicUuid: '00002a6e-0000-1000-8000-00805f9b34fb', dataView: new DataView(tempBuf) },
    { characteristicUuid: '00002a6f-0000-1000-8000-00805f9b34fb', dataView: new DataView(humBuf) },
    { characteristicUuid: '00002a6d-0000-1000-8000-00805f9b34fb', dataView: new DataView(presBuf) },
    { characteristicUuid: '00002a78-0000-1000-8000-00805f9b34fb', dataView: new DataView(rainBuf) },
  ];
}

export async function requestAndConnectBleDevice(
  profile: BleScanProfile,
  onCharacteristicUpdate: (
    charUuid: string,
    decoded: DecodedGattPatch,
    hex: string
  ) => void,
  onDisconnect: () => void
): Promise<{
  device: BluetoothDevice;
  server: BluetoothRemoteGATTServer;
  characteristics: GattCharacteristicSummary[];
  initialLogs: BlePacketLogEntry[];
}> {
  const support = checkWebBluetoothSupport();
  if (!support.supported) {
    throw new Error(support.reason || 'Web Bluetooth is not supported.');
  }

  const optionalServices: BluetoothServiceUUID[] = [
    BLE_SERVICES.ENVIRONMENTAL_SENSING,
    BLE_SERVICES.BATTERY,
    BLE_SERVICES.DEVICE_INFO,
    BLE_SERVICES.NORDIC_UART,
  ];

  const options: RequestDeviceOptions =
    profile === 'environmental'
      ? {
          filters: [{ services: [BLE_SERVICES.ENVIRONMENTAL_SENSING] }],
          optionalServices,
        }
      : profile === 'uart'
      ? {
          filters: [{ services: [BLE_SERVICES.NORDIC_UART] }],
          optionalServices,
        }
      : {
          acceptAllDevices: true,
          optionalServices,
        };

  const device = await navigator.bluetooth.requestDevice(options);
  device.addEventListener('gattserverdisconnected', onDisconnect);

  if (!device.gatt) {
    throw new Error('Selected Bluetooth device does not expose a GATT server.');
  }

  const server = await device.gatt.connect();
  const services = await server.getPrimaryServices();

  const characteristics: GattCharacteristicSummary[] = [];
  const initialLogs: BlePacketLogEntry[] = [];

  for (const service of services) {
    const serviceUuid = service.uuid.toLowerCase();
    const serviceLabel = formatUuidLabel(serviceUuid);

    let chars: BluetoothRemoteGATTCharacteristic[] = [];
    try {
      chars = await service.getCharacteristics();
    } catch {
      continue;
    }

    for (const char of chars) {
      const charUuid = char.uuid.toLowerCase();
      const props: string[] = [];
      if (char.properties.read) props.push('READ');
      if (char.properties.notify) props.push('NOTIFY');
      if (char.properties.indicate) props.push('INDICATE');
      if (char.properties.write) props.push('WRITE');

      let lastValueDisplay: string | undefined;
      let lastHex: string | undefined;
      let subscribed = false;

      if (char.properties.read) {
        try {
          const val = await char.readValue();
          const hex = dataViewToHex(val);
          const decoded = decodeGattCharacteristic(charUuid, val);
          lastValueDisplay = decoded.display;
          lastHex = hex;
          onCharacteristicUpdate(charUuid, decoded, hex);
          initialLogs.push({
            id: `${charUuid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: Date.now(),
            source: formatUuidLabel(charUuid),
            summary: decoded.display,
            hex,
          });
        } catch {
          // Some characteristics reject initial read
        }
      }

      if (char.properties.notify || char.properties.indicate) {
        try {
          await char.startNotifications();
          subscribed = true;
          char.addEventListener('characteristicvaluechanged', (event: Event) => {
            const target = event.target as BluetoothRemoteGATTCharacteristic | null;
            if (!target?.value) return;
            const hex = dataViewToHex(target.value);
            const decoded = decodeGattCharacteristic(charUuid, target.value);
            onCharacteristicUpdate(charUuid, decoded, hex);
          });
        } catch {
          subscribed = false;
        }
      }

      characteristics.push({
        serviceUuid,
        serviceLabel,
        characteristicUuid: charUuid,
        characteristicLabel: formatUuidLabel(charUuid),
        properties: props,
        lastValueDisplay,
        lastHex,
        subscribed,
      });
    }
  }

  return { device, server, characteristics, initialLogs };
}
