import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildVirtualEnvironmentalFrames,
  checkWebBluetoothSupport,
  dataViewToHex,
  decodeGattCharacteristic,
  formatUuidLabel,
  requestAndConnectBleDevice,
} from '../services/bluetoothService';
import type {
  BleConnectionStatus,
  BlePacketLogEntry,
  BleScanProfile,
  GattCharacteristicSummary,
  SensorTelemetrySnapshot,
} from '../types/weather';

const WORKER_SCRIPT = `
let timerId = null;
self.onmessage = function(e) {
  const { cmd, intervalMs } = e.data || {};
  if (cmd === 'start') {
    if (timerId !== null) clearInterval(timerId);
    timerId = setInterval(() => {
      self.postMessage({ type: 'tick', now: Date.now() });
    }, intervalMs || 2000);
  } else if (cmd === 'stop') {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
  }
};
`;

export function useBluetoothSensor(baselineTempC = 16.5) {
  const btSupport = useMemo(() => checkWebBluetoothSupport(), []);

  const [scanProfile, setScanProfile] = useState<BleScanProfile>('environmental');
  const [status, setStatus] = useState<BleConnectionStatus>('disconnected');
  const [deviceName, setDeviceName] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [latest, setLatest] = useState<SensorTelemetrySnapshot | null>(null);
  const [history, setHistory] = useState<SensorTelemetrySnapshot[]>([]);
  const [characteristics, setCharacteristics] = useState<
    GattCharacteristicSummary[]
  >([]);
  const [packetLog, setPacketLog] = useState<BlePacketLogEntry[]>([]);

  const bleDeviceRef = useRef<BluetoothDevice | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const fallbackTimerRef = useRef<number | null>(null);
  const virtualStepRef = useRef(0);
  const baselineTempRef = useRef(baselineTempC);

  useEffect(() => {
    baselineTempRef.current = baselineTempC;
  }, [baselineTempC]);

  const stopVirtualStream = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.postMessage({ cmd: 'stop' });
      workerRef.current.terminate();
      workerRef.current = null;
    }
    if (fallbackTimerRef.current !== null) {
      window.clearInterval(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopVirtualStream();
      if (bleDeviceRef.current?.gatt?.connected) {
        bleDeviceRef.current.gatt.disconnect();
      }
    };
  }, [stopVirtualStream]);

  const applyDecodedPacket = useCallback(
    (
      charUuid: string,
      patch: Partial<SensorTelemetrySnapshot>,
      display: string,
      hex: string
    ) => {
      const now = Date.now();
      setLatest((prev) => {
        const next: SensorTelemetrySnapshot = {
          ...(prev || { timestamp: now }),
          ...patch,
          timestamp: now,
        };
        setHistory((hist) => [...hist.slice(-39), next]);
        return next;
      });

      setCharacteristics((prev) =>
        prev.map((c) =>
          c.characteristicUuid === charUuid.toLowerCase()
            ? { ...c, lastValueDisplay: display, lastHex: hex }
            : c
        )
      );

      setPacketLog((prev) => [
        {
          id: `${charUuid}-${now}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: now,
          source: formatUuidLabel(charUuid),
          summary: display,
          hex,
        },
        ...prev.slice(0, 29),
      ]);
    },
    []
  );

  const disconnect = useCallback(() => {
    stopVirtualStream();
    if (bleDeviceRef.current?.gatt?.connected) {
      bleDeviceRef.current.gatt.disconnect();
    }
    bleDeviceRef.current = null;
    setStatus('disconnected');
    setDeviceName(null);
  }, [stopVirtualStream]);

  const connectBluetooth = useCallback(async () => {
    stopVirtualStream();
    setErrorMsg(null);
    setStatus('scanning');
    setPacketLog([]);
    setCharacteristics([]);

    try {
      const result = await requestAndConnectBleDevice(
        scanProfile,
        (charUuid, decoded, hex) => {
          applyDecodedPacket(charUuid, decoded.patch, decoded.display, hex);
        },
        () => {
          setStatus('disconnected');
          setDeviceName(null);
        }
      );

      bleDeviceRef.current = result.device;
      setDeviceName(result.device.name || 'BLE Environmental Node');
      setCharacteristics(result.characteristics);
      if (result.initialLogs.length > 0) {
        setPacketLog(result.initialLogs);
      }
      setStatus('connected');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to connect to Bluetooth device.';
      if (
        msg.toLowerCase().includes('cancelled') ||
        msg.toLowerCase().includes('canceled')
      ) {
        setStatus('disconnected');
        return;
      }
      setErrorMsg(msg);
      setStatus('error');
    }
  }, [scanProfile, stopVirtualStream, applyDecodedPacket]);

  const emitVirtualFrame = useCallback(() => {
    const step = virtualStepRef.current++;
    const frames = buildVirtualEnvironmentalFrames(
      step,
      baselineTempRef.current
    );
    for (const f of frames) {
      const decoded = decodeGattCharacteristic(f.characteristicUuid, f.dataView);
      const hex = dataViewToHex(f.dataView);
      applyDecodedPacket(
        f.characteristicUuid,
        decoded.patch,
        decoded.display,
        hex
      );
    }
  }, [applyDecodedPacket]);

  const startVirtualTest = useCallback(() => {
    if (bleDeviceRef.current?.gatt?.connected) {
      bleDeviceRef.current.gatt.disconnect();
      bleDeviceRef.current = null;
    }
    stopVirtualStream();
    setErrorMsg(null);
    setStatus('virtual-test');
    setDeviceName('Virtual GATT 0x181A Test Node');
    setHistory([]);
    setPacketLog([]);
    virtualStepRef.current = 0;

    setCharacteristics([
      {
        serviceUuid: '0000181a-0000-1000-8000-00805f9b34fb',
        serviceLabel: 'Environmental Sensing (0x181A)',
        characteristicUuid: '00002a6e-0000-1000-8000-00805f9b34fb',
        characteristicLabel: 'Temperature (0x2A6E)',
        properties: ['READ', 'NOTIFY'],
        subscribed: true,
      },
      {
        serviceUuid: '0000181a-0000-1000-8000-00805f9b34fb',
        serviceLabel: 'Environmental Sensing (0x181A)',
        characteristicUuid: '00002a6f-0000-1000-8000-00805f9b34fb',
        characteristicLabel: 'Humidity (0x2A6F)',
        properties: ['READ', 'NOTIFY'],
        subscribed: true,
      },
      {
        serviceUuid: '0000181a-0000-1000-8000-00805f9b34fb',
        serviceLabel: 'Environmental Sensing (0x181A)',
        characteristicUuid: '00002a6d-0000-1000-8000-00805f9b34fb',
        characteristicLabel: 'Barometric Pressure (0x2A6D)',
        properties: ['READ', 'NOTIFY'],
        subscribed: true,
      },
      {
        serviceUuid: '0000181a-0000-1000-8000-00805f9b34fb',
        serviceLabel: 'Environmental Sensing (0x181A)',
        characteristicUuid: '00002a78-0000-1000-8000-00805f9b34fb',
        characteristicLabel: 'Rainfall (0x2A78)',
        properties: ['READ', 'NOTIFY'],
        subscribed: true,
      },
    ]);

    emitVirtualFrame();

    // Run virtual timer in a dedicated Web Worker so background tabs keep ticking reliably
    try {
      const blob = new Blob([WORKER_SCRIPT], { type: 'application/javascript' });
      const workerUrl = URL.createObjectURL(blob);
      const worker = new Worker(workerUrl);
      URL.revokeObjectURL(workerUrl);
      worker.onmessage = () => emitVirtualFrame();
      worker.postMessage({ cmd: 'start', intervalMs: 2000 });
      workerRef.current = worker;
    } catch {
      fallbackTimerRef.current = window.setInterval(emitVirtualFrame, 2000);
    }
  }, [stopVirtualStream, emitVirtualFrame]);

  // Inject a single synthetic GATT 0x2A78 packet for instant threshold alert verification
  const injectRainIntensityReading = useCallback(
    (rainfallMm: number) => {
      const clampedMm = Math.max(0, Math.min(200, rainfallMm));
      const rainBuf = new ArrayBuffer(2);
      new DataView(rainBuf).setUint16(0, Math.round(clampedMm * 10), true);
      const view = new DataView(rainBuf);
      const charUuid = '00002a78-0000-1000-8000-00805f9b34fb';
      const decoded = decodeGattCharacteristic(charUuid, view);
      const hex = dataViewToHex(view);
      if (status === 'disconnected' || status === 'error') {
        setDeviceName((prev) => prev || 'Virtual GATT 0x181A Test Node');
      }
      applyDecodedPacket(charUuid, decoded.patch, decoded.display, hex);
    },
    [applyDecodedPacket, status]
  );

  return {
    btSupport,
    scanProfile,
    setScanProfile,
    status,
    deviceName,
    errorMsg,
    latest,
    history,
    characteristics,
    packetLog,
    connectBluetooth,
    startVirtualTest,
    disconnect,
    injectRainIntensityReading,
  };
}
