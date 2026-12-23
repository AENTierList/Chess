import { BLE, CMD_BATTERY, CMD_REALTIME, encodeBoard, fromHex, fromPlacement } from './protocol';
import { START_PLACEMENT } from './sync';

export type LinkState = 'off' | 'searching' | 'connecting' | 'connected' | 'lost' | 'error';

export interface TransportEvents {
  onState(state: LinkState, message?: string): void;
  onData(data: Uint8Array): void;
}

export interface BoardTransport {
  kind: 'native' | 'web' | 'sim';
  connect(ev: TransportEvents): void;
  disconnect(): void;
  requestBattery(): void;
}

// ---- iPhone app: the native shell (ios/) does the Bluetooth part ----------------------------

type NativeMessage = { type: 'state'; state: LinkState; message?: string } | { type: 'data'; hex: string };
declare global {
  interface Window {
    webkit?: { messageHandlers?: { chessnut?: { postMessage(m: unknown): void } } };
    __chessnut?: (m: NativeMessage) => void;
    __brett?: { set(placement: string): void; drop(): void };
  }
}

function nativeTransport(): BoardTransport {
  const post = (cmd: string) => window.webkit!.messageHandlers!.chessnut!.postMessage({ cmd });
  return {
    kind: 'native',
    connect(ev) {
      window.__chessnut = (m) => (m.type === 'data' ? ev.onData(fromHex(m.hex)) : ev.onState(m.state, m.message));
      post('connect');
    },
    disconnect: () => post('disconnect'),
    requestBattery: () => post('battery'),
  };
}

// ---- Browsers with Web Bluetooth (Chrome, Bluefy) -------------------------------------------

function webTransport(): BoardTransport {
  let device: any = null;
  let write: any = null;
  let wanted = false;
  const send = (cmd: number[]) => {
    const data = new Uint8Array(cmd);
    return write?.writeValueWithResponse ? write.writeValueWithResponse(data) : write?.writeValue(data);
  };
  return {
    kind: 'web',
    async connect(ev) {
      wanted = true;
      const onData = (e: any) => {
        const v: DataView = e.target.value;
        ev.onData(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
      };
      const open = async () => {
        ev.onState('connecting');
        const server = await device.gatt.connect();
        const fen = await (await server.getPrimaryService(BLE.fenService)).getCharacteristic(BLE.fenNotify);
        const op = await server.getPrimaryService(BLE.opService);
        write = await op.getCharacteristic(BLE.opWrite);
        const resp = await op.getCharacteristic(BLE.opNotify);
        for (const c of [fen, resp]) {
          c.addEventListener('characteristicvaluechanged', onData);
          await c.startNotifications();
        }
        await send(CMD_REALTIME);
        ev.onState('connected');
      };
      try {
        ev.onState('searching');
        device = await (navigator as any).bluetooth.requestDevice({
          filters: [{ namePrefix: BLE.namePrefix }],
          optionalServices: [BLE.fenService, BLE.opService],
        });
        device.addEventListener('gattserverdisconnected', async () => {
          write = null;
          for (let i = 0; wanted && i < 10; i++) {
            ev.onState('lost');
            await new Promise((r) => setTimeout(r, 2000));
            if (!wanted) return;
            try {
              return await open();
            } catch {
              /* out of reach – try again */
            }
          }
          if (wanted) ev.onState('error', 'Verbindung zum Brett verloren.');
        });
        await open();
      } catch (e) {
        const err = e as Error;
        wanted = false;
        // Closing the device picker is not an error.
        if (err.name === 'NotFoundError') ev.onState('off');
        else ev.onState('error', err.message);
      }
    },
    disconnect() {
      wanted = false;
      device?.gatt?.disconnect();
    },
    requestBattery: () => void Promise.resolve(send(CMD_BATTERY)).catch(() => {}),
  };
}

// ---- Simulated board (?brett=sim): real reports, controlled with window.__brett ---------------

function simTransport(): BoardTransport {
  let ev: TransportEvents | null = null;
  return {
    kind: 'sim',
    connect(e) {
      ev = e;
      const report = (p: string) => ev?.onData(encodeBoard(fromPlacement(p)));
      window.__brett = { set: report, drop: () => ev?.onState('lost') };
      e.onState('connected');
      report(START_PLACEMENT);
    },
    disconnect: () => void (ev = null),
    requestBattery: () => ev?.onData(new Uint8Array([0x2a, 0x02, 80, 0])),
  };
}

/** null = this browser cannot reach the board. */
export function createTransport(): BoardTransport | null {
  if (window.webkit?.messageHandlers?.chessnut) return nativeTransport();
  if (new URLSearchParams(location.search).get('brett') === 'sim') return simTransport();
  if ((navigator as any).bluetooth?.requestDevice) return webTransport();
  return null;
}
