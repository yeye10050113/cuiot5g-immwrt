# ImmortalWrt for Smawave STX1090 (CUIoT-5GCPE-6)

[中文说明](README.zh-CN.md) · [Technical details](README.stx1090.md)

Open-source ImmortalWrt (`openwrt-24.10`) port for the **Smawave STX1090** CPE, also known as carrier model **CUIoT-5GCPE-6** (`smawave,stx1090`).

This repository is a full ImmortalWrt source tree plus board support, packages, and patches for this device. Upstream ImmortalWrt remains licensed under **GPL-2.0-only** (see [`COPYING`](COPYING) and [`LICENSES/GPL-2.0`](LICENSES/GPL-2.0)).

## Hardware overview

| Item | Detail |
| --- | --- |
| Device | Smawave STX1090 / CUIoT-5GCPE-6 |
| SoC / target | MediaTek MT7621 · `ramips/mt7621` · Linux 6.6 |
| Flash | NAND with A/B dual slots |
| Wi-Fi | MT7603E (2.4 GHz) + MT7663E (5 GHz) |
| 5G modem | Fibocom FM650-CN (USB, `2cb7:0a05`) |
| Ethernet | 5× LAN (no Ethernet WAN; WAN is via 5G) |
| LEDs / modem reset | I2C AW9523 (`0x5b`), not SoC GPIO |

Status: boot, LAN, Wi-Fi, FM650, LEDs, QModem Next, and ttyd have been verified on hardware. The A/B slot switch CLI/LuCI path that writes the `zone` partition is experimental and not fully validated on device.

## Added plugins and features

- **QModem Next** — `luci-app-qmodem-next` plus the [`qmodem`](https://github.com/FUjr/QModem) feed for modem management and dial-up
- **Fibocom GTRNDIS dial fix** — patch for Fibocom NCM/ECM/RNDIS when PDP is up but `AT+GTRNDIS?` drops or `usb0` has no carrier (`stx1090/patches/qmodem-modem_dial-fibocom-gtrndis-dialfix.patch`)
- **ttyd** — web terminal on port 7681 (`luci-app-ttyd`)
- **AW9523 LED / GPIO** — chassis LEDs and modem reset via I2C expander, with kernel pinctrl patches and `i2c-dev` fallback
- **A/B slot switch (LuCI)** — System → A/B Slot Switch, backed by `stx1090-slot` CLI (experimental)
- **FM650 USB hotplug** — forces High-Speed re-enumeration to avoid SuperSpeed xHCI hangs during QModem probe
- **LuCI Argon theme** — selected by default on this board only
- Board networking defaults: five LAN ports, CN regulatory domain, band SSIDs `ImmortalWrt-2.4G` / `ImmortalWrt-5G`

## Build instructions

Use a Linux build host (Debian/Ubuntu recommended). Do **not** run the build as root.

```sh
git clone -b openwrt-24.10 https://github.com/yeye10050113/cuiot5g-immwrt.git
cd cuiot5g-immwrt

./scripts/feeds update -a
./scripts/feeds install -a

# Optional but recommended for Fibocom dial reliability:
#   cd feeds/qmodem && git apply ../../stx1090/patches/qmodem-modem_dial-fibocom-gtrndis-dialfix.patch && cd ../..

cp stx1090/stx1090.diffconfig .config
make defconfig
make -j"$(nproc)"
```

Artifacts appear under `bin/targets/ramips/mt7621/`:

| File | Role | Size limit |
| --- | --- | --- |
| `*-squashfs-kernel.bin` | Kernel image for slot A | 5 MiB (legacy uImage) |
| `*-squashfs-rootfs.bin` | UBI rootfs for slot A | 36 MiB |

Notes:

- Kernel and rootfs must be used as a matching pair (DTS fixes `ubi.mtd=ubi0` and makes `zone` writable).
- The `qmodem` feed tracks `main` and is not pinned; record the feed commit before a reproducible build.
- Build outputs, `.config`, `feeds/`, and `key-build*` are gitignored — do not commit firmware images or signing keys.
- Host package dependencies match upstream ImmortalWrt; see the [upstream build guide](https://openwrt.org/docs/guide-developer/toolchain/install-buildsystem) if `make` reports missing tools.

### Default access (change before production use)

- LAN: `192.168.1.1/24`
- LuCI: `http://192.168.1.1/`
- SSH: `root@192.168.1.1`
- ttyd: `http://192.168.1.1:7681/`

The root password is empty by default and Wi-Fi starts open. Set an admin password and Wi-Fi credentials before deploying.

## License

GPL-2.0-only, same as ImmortalWrt / OpenWrt. See [`COPYING`](COPYING).

## Relationship to upstream

- Upstream: [immortalwrt/immortalwrt](https://github.com/immortalwrt/immortalwrt) (`openwrt-24.10`)
- Device-specific work lives mainly under `target/linux/ramips/` (DTS, image recipe, AW9523 patches, base-files) and `stx1090/`

For board layout, LED map, slot tool behavior, and known limitations, see [README.stx1090.md](README.stx1090.md).
