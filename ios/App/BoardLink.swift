import CoreBluetooth
import UIKit

/// Bluetooth link to a Chessnut board (Air, Air+, Go, Pro). It only passes the raw reports on;
/// what they mean is decided in the web app (src/board), so changes there need no new app build.
/// Protocol: https://github.com/chessnutech/Chessnut_eBoards
final class BoardLink: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    var onState: ((String, String?) -> Void)?
    var onData: ((Data) -> Void)?

    private let fenService = CBUUID(string: "1b7e8261-2877-41c3-b46e-cf057c562023")
    private let fenNotify = CBUUID(string: "1b7e8262-2877-41c3-b46e-cf057c562023")
    private let opService = CBUUID(string: "1b7e8271-2877-41c3-b46e-cf057c562023")
    private let opWrite = CBUUID(string: "1b7e8272-2877-41c3-b46e-cf057c562023")
    private let opNotify = CBUUID(string: "1b7e8273-2877-41c3-b46e-cf057c562023")

    private var central: CBCentralManager?
    private var board: CBPeripheral?
    private var writeChar: CBCharacteristic?
    private var fenReady = false
    private var opReady = false
    private var connected = false
    private var wanted = false
    private var searchTimer: Timer?

    func connect() {
        wanted = true
        if connected {
            // The page was reloaded: report again and ask for the current position.
            report("connected")
            requestPosition()
            return
        }
        report("searching")
        if let central = central {
            if central.state == .poweredOn { start() } else { explain(central.state) }
        } else {
            // Creating the manager triggers the iOS permission question.
            central = CBCentralManager(delegate: self, queue: .main)
        }
    }

    func disconnect() {
        wanted = false
        searchTimer?.invalidate()
        central?.stopScan()
        if let board = board { central?.cancelPeripheralConnection(board) }
        reset()
        board = nil
        report("off")
    }

    func requestPosition() { send([0x21, 0x01, 0x00]) }
    func requestBattery() { send([0x29, 0x01, 0x00]) }

    // MARK: helpers

    private func report(_ state: String, _ message: String? = nil) {
        UIApplication.shared.isIdleTimerDisabled = state == "connected"
        onState?(state, message)
    }

    private func reset() {
        writeChar = nil
        fenReady = false
        opReady = false
        connected = false
    }

    private func send(_ bytes: [UInt8]) {
        guard let board = board, let char = writeChar else { return }
        board.writeValue(Data(bytes), for: char, type: char.properties.contains(.write) ? .withResponse : .withoutResponse)
    }

    private func start() {
        guard let central = central, !central.isScanning, board == nil else { return }
        // A board that iOS already holds a connection to does not show up in a scan.
        if let known = central.retrieveConnectedPeripherals(withServices: [fenService]).first {
            open(known)
            return
        }
        central.scanForPeripherals(withServices: nil)
        searchTimer?.invalidate()
        searchTimer = Timer.scheduledTimer(withTimeInterval: 30, repeats: false) { [weak self] _ in
            guard let self = self, self.board == nil else { return }
            self.central?.stopScan()
            self.wanted = false
            self.report("error", "Kein Brett gefunden. Ist es eingeschaltet und nicht mit einer anderen App verbunden?")
        }
    }

    private func open(_ peripheral: CBPeripheral) {
        searchTimer?.invalidate()
        central?.stopScan()
        board = peripheral
        peripheral.delegate = self
        report("connecting")
        central?.connect(peripheral)
    }

    private func explain(_ state: CBManagerState) {
        switch state {
        case .poweredOff: report("error", "Bluetooth ist ausgeschaltet.")
        case .unauthorized: report("error", "Bluetooth ist nicht erlaubt: Einstellungen → Schach Brett → Bluetooth.")
        case .unsupported: report("error", "Dieses Gerät kann kein Bluetooth LE.")
        default: break
        }
    }

    // MARK: CBCentralManagerDelegate

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        guard wanted else { return }
        if central.state == .poweredOn {
            reset()
            if let board = board { open(board) } else { start() }
        } else {
            reset()
            explain(central.state)
        }
    }

    func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
        let name = (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? peripheral.name ?? ""
        guard board == nil, name.lowercased().hasPrefix("chessnut") else { return }
        open(peripheral)
    }

    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        peripheral.discoverServices([fenService, opService])
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        guard wanted else { return }
        report("lost")
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in
            guard let self = self, self.wanted, !self.connected else { return }
            self.central?.connect(peripheral)
        }
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        reset()
        guard wanted, peripheral == board else { return }
        report("lost")
        // Stays pending until the board is back in range.
        central.connect(peripheral)
    }

    // MARK: CBPeripheralDelegate

    func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        let services = peripheral.services ?? []
        guard services.contains(where: { $0.uuid == fenService }) else {
            disconnect()
            report("error", "Das gefundene Gerät meldet keine Figuren.")
            return
        }
        services.forEach { peripheral.discoverCharacteristics(nil, for: $0) }
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        for char in service.characteristics ?? [] {
            switch char.uuid {
            case fenNotify, opNotify: peripheral.setNotifyValue(true, for: char)
            case opWrite: writeChar = char
            default: break
            }
        }
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateNotificationStateFor characteristic: CBCharacteristic, error: Error?) {
        if characteristic.uuid == fenNotify { fenReady = characteristic.isNotifying }
        if characteristic.uuid == opNotify { opReady = characteristic.isNotifying }
        guard fenReady, opReady, writeChar != nil, !connected else { return }
        connected = true
        report("connected")
        requestPosition()
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        if let value = characteristic.value { onData?(value) }
    }
}
