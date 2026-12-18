# ImmortalWrt · Smawave STX1090（CUIoT-5GCPE-6）移植

[English](README.md) · [技术细节](README.stx1090.md)

面向 **Smawave STX1090** CPE（运营商型号 **CUIoT-5GCPE-6**，设备名 `smawave,stx1090`）的 ImmortalWrt（`openwrt-24.10`）开源移植。

本仓库是完整的 ImmortalWrt 源码树，并包含本机型的板级支持、软件包与补丁。上游 ImmortalWrt 使用 **GPL-2.0-only** 许可（见 [`COPYING`](COPYING) 与 [`LICENSES/GPL-2.0`](LICENSES/GPL-2.0)）。

## 硬件概览

| 项目 | 内容 |
| --- | --- |
| 设备 | Smawave STX1090 / CUIoT-5GCPE-6 |
| SoC / 目标 | MediaTek MT7621 · `ramips/mt7621` · 内核 6.6 |
| 闪存 | NAND，A/B 双槽 |
| 无线 | MT7603E（2.4 GHz）+ MT7663E（5 GHz） |
| 5G 模组 | Fibocom FM650-CN（USB，`2cb7:0a05`） |
| 网口 | 5 × LAN（无以太网 WAN，WAN 走 5G） |
| 指示灯 / 模组复位 | I2C AW9523（`0x5b`），不是 SoC GPIO |

状态：启动、LAN、Wi-Fi、FM650、LED、QModem Next、ttyd 已在实机验证。写入 `zone` 分区的 A/B 槽切换 CLI / LuCI 路径为实验性功能，尚未在硬件上完整验证。

## 新增插件与功能

- **QModem Next** — `luci-app-qmodem-next` 与 [`qmodem`](https://github.com/FUjr/QModem) feed，用于模组管理与拨号
- **Fibocom GTRNDIS 拨号修复** — 针对 Fibocom NCM/ECM/RNDIS：PDP 已获取地址但 `AT+GTRNDIS?` 变为 0，或 `usb0` 无 carrier 时的拨号修复（`stx1090/patches/qmodem-modem_dial-fibocom-gtrndis-dialfix.patch`）
- **ttyd** — Web 终端，端口 7681（`luci-app-ttyd`）
- **AW9523 LED / GPIO** — 经 I2C 扩展芯片驱动机壳灯与模组复位；含内核 pinctrl 补丁与 `i2c-dev` 回退
- **A/B 槽切换（LuCI）** —「系统 → A/B 槽位切换」，底层为 `stx1090-slot` CLI（实验）
- **FM650 USB hotplug** — 强制高速（High-Speed）重新枚举，避免 QModem 探测时 SuperSpeed 下 xHCI 挂死
- **LuCI Argon 主题** — 仅在本机型默认启用
- 网络默认：五口 LAN、国家码 CN、SSID `ImmortalWrt-2.4G` / `ImmortalWrt-5G`

## 编译说明

需要 Linux 构建机（推荐 Debian / Ubuntu）。**不要**用 root 编译。

```sh
git clone -b openwrt-24.10 https://github.com/yeye10050113/cuiot5g-immwrt.git
cd cuiot5g-immwrt

./scripts/feeds update -a
./scripts/feeds install -a

# 建议应用 Fibocom 拨号修复：
#   cd feeds/qmodem && git apply ../../stx1090/patches/qmodem-modem_dial-fibocom-gtrndis-dialfix.patch && cd ../..

cp stx1090/stx1090.diffconfig .config
make defconfig
make -j"$(nproc)"
```

产物位于 `bin/targets/ramips/mt7621/`：

| 文件 | 用途 | 大小限制 |
| --- | --- | --- |
| `*-squashfs-kernel.bin` | A 槽内核 | 5 MiB（legacy uImage） |
| `*-squashfs-rootfs.bin` | A 槽 UBI rootfs | 36 MiB |

说明：

- 内核与 rootfs **必须成对**使用（DTS 固定 `ubi.mtd=ubi0`，并让 `zone` 可写）。
- `qmodem` feed 跟随 `main`，未固定提交；可复现构建前请记录 feed 的 commit。
- 构建产物、`.config`、`feeds/`、`key-build*` 已被 `.gitignore` 排除，**不要**提交固件镜像或签名密钥。
- 主机依赖与上游 ImmortalWrt 一致；缺工具时参考 [上游编译环境说明](https://openwrt.org/docs/guide-developer/toolchain/install-buildsystem)。

### 默认访问（上线前务必修改）

- LAN：`192.168.1.1/24`
- LuCI：`http://192.168.1.1/`
- SSH：`root@192.168.1.1`
- ttyd：`http://192.168.1.1:7681/`

默认 root 密码为空，Wi-Fi 默认开放。部署前请设置管理密码与 Wi-Fi 密码。

## 许可证

GPL-2.0-only，与 ImmortalWrt / OpenWrt 一致。见 [`COPYING`](COPYING)。

## 与上游的关系

- 上游：[immortalwrt/immortalwrt](https://github.com/immortalwrt/immortalwrt)（`openwrt-24.10`）
- 本机型改动主要在 `target/linux/ramips/`（DTS、镜像配方、AW9523 补丁、base-files）以及 `stx1090/`

分区布局、LED 映射、槽位工具行为与已知限制见 [README.stx1090.md](README.stx1090.md)。
