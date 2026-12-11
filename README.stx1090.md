# Smawave STX1090 / CUIoT-5GCPE-6

ImmortalWrt `openwrt-24.10` with a first port of the Smawave STX1090
(CUIoT-5GCPE-6). Device name: `smawave,stx1090`. Target: `ramips/mt7621`.

This tree has not been flashed. Do not write it to a CPE from here.

## What is in the tree

- DTS `target/linux/ramips/dts/mt7621_smawave_stx1090.dts`
- Image profile `smawave_stx1090` in `target/linux/ramips/image/mt7621.mk`
- LAN-only switch config. No Ethernet WAN.
- Wi-Fi packages for MT7603E (`14c3:7603`) and MT7663E (`14c3:7663`)
- USB 3.0, CDC-NCM, and `option` serial for the Fibocom FM650
  (`2cb7:0a05`, AT on `ttyUSB1`)

The image profile builds two files, not a sysupgrade:

| File | Size limit | Stock slot |
| --- | --- | --- |
| `kernel.bin` | 5 MiB legacy uImage | `kernel1` / U-Boot `linux1` |
| `rootfs.bin` | 36 MiB UBI | `ubi1` / U-Boot `rootfs1` |

The DTS mounts `ubi.mtd=ubi1` because the collected unit boots slot 1.
`sysupgrade` is refused in `platform.sh`.

## What is kept

Read-only in the DTS: Bootloader, Config, Factory, inventory, customer,
zone, reserved0, reserved1, reserved2. Factory calibration and the
inventory partition (model, serial, board type) are not part of the
image.

## What is not done

- No flash, no sysupgrade, no U-Boot write.
- NAND start offsets are inferred. The stock kernel did not export them.
- Which RJ45 jack is which switch port is unknown. All five PHYs are LAN.
- GPIO LEDs are not mapped. Reset is GPIO 18, active-low assumed.
- The 5 GHz EEPROM cell is the usual Factory offset `0x8000`. That offset
  was not read back from this board. The 2.4 GHz cell is Factory `0x0`,
  and the MAC at offset 4 matched the stock 2.4 GHz radio.
- LAN MAC is that radio MAC minus 5, which matched stock `eth0` on the
  one unit that was read. It is not confirmed on a second unit.
- QModem is not in this tree. The image only has the USB drivers the
  modem needs (`cdc_ncm`, `option`).
- Slot 0 (`kernel0` + `ubi0`) is described and left unused.

## Build

```
./scripts/feeds update -a
./scripts/feeds install -a
cat > .config << 'EOF'
CONFIG_TARGET_ramips=y
CONFIG_TARGET_ramips_mt7621=y
CONFIG_TARGET_ramips_mt7621_DEVICE_smawave_stx1090=y
EOF
make defconfig
make -j$(nproc)
```

Artifacts land under `bin/targets/ramips/mt7621/`.
