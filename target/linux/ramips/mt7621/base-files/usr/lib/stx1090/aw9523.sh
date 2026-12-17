# AW9523 access over i2c-dev for the STX1090, used only when the kernel
# pinctrl-aw9523 driver is not bound (no /sys/class/leds nodes).
# Sourced by stx1090-leds, stx1090-modem-reset and /etc/init.d/stx1090-aw9523.
#
# Pin map (stock names pX_Y, pin = X*8+Y):
#   sim-green p0_0, sim-red p0_1, sim-blue p0_2  (active low)
#   wifi p1_2, tel p1_4                          (active low)
#   modem-reset p0_7                             (active high; high = module off)

AW_ADDR=0x5b
AW_REG_OUT0=0x02
AW_REG_OUT1=0x03
AW_REG_CFG0=0x04
AW_REG_CFG1=0x05
AW_REG_ID=0x10
AW_REG_GCR=0x11
AW_REG_MODE0=0x12
AW_REG_MODE1=0x13
AW_REG_SOFT_RESET=0x7f
AW_BUS=
AW_RUN="${STX1090_AW_RUN:-/var/run}"

aw_find_bus() {
	local d b

	for d in /sys/bus/i2c/devices/*-005b; do
		[ -e "$d" ] || continue
		b=${d##*/}
		AW_BUS=${b%%-*}
		return 0
	done
	return 1
}

aw_driver_bound() {
	[ -e "/sys/bus/i2c/drivers/aw9523-pinctrl/${AW_BUS}-005b" ]
}

# True when the kernel driver is absent and i2c-tools can reach the chip.
aw_available() {
	[ -n "$AW_BUS" ] || aw_find_bus || return 1
	aw_driver_bound && return 1
	command -v i2cset >/dev/null 2>&1 && command -v i2cget >/dev/null 2>&1
}

aw_rd() {
	i2cget -y -f "$AW_BUS" "$AW_ADDR" "$1" 2>/dev/null
}

aw_wr() {
	i2cset -y -f "$AW_BUS" "$AW_ADDR" "$1" "$2" 2>/dev/null
}

nap() {
	sleep 0.25 2>/dev/null || sleep 1
}

# Prints "port bit active_low" for a LED name.
aw_led_pin() {
	case "$1" in
	sim-green) echo "0 0 1" ;;
	sim-red) echo "0 1 1" ;;
	sim-blue) echo "0 2 1" ;;
	wifi) echo "1 2 1" ;;
	tel) echo "1 4 1" ;;
	modem-reset) echo "0 7 0" ;;
	*) return 1 ;;
	esac
}

# aw_set_led NAME 0|1  (class brightness semantics, polarity handled here)
aw_set_led() {
	local pin port bit alow reg cur level new

	pin=$(aw_led_pin "$1") || return 1
	set -- "$1" "$2" $pin
	port=$3 bit=$4 alow=$5
	reg=$AW_REG_OUT0
	[ "$port" = 1 ] && reg=$AW_REG_OUT1
	cur=$(aw_rd "$reg") || return 1
	level=$2
	[ "$alow" = 1 ] && level=$((1 - level))
	if [ "$level" = 1 ]; then
		new=$((cur | (1 << bit)))
	else
		new=$((cur & ~(1 << bit) & 0xff))
	fi
	aw_wr "$reg" "$new"
}

# Soft reset releases every pin (the state in which the FM650 enumerates),
# then takes only the pins this board uses: LEDs off, modem-reset low.
# GCR bit4 selects push-pull on port 0 so modem-reset can really drive high.
aw_fallback_init() {
	local id

	aw_wr $AW_REG_SOFT_RESET 0x00 || return 1
	sleep 1
	id=$(aw_rd $AW_REG_ID) || return 1
	[ "$((id))" = $((0x23)) ] || return 1
	aw_wr $AW_REG_GCR 0x10 || return 1
	aw_wr $AW_REG_OUT0 0x07 || return 1
	aw_wr $AW_REG_OUT1 0x14 || return 1
	aw_wr $AW_REG_MODE0 0xff || return 1
	aw_wr $AW_REG_MODE1 0xff || return 1
	aw_wr $AW_REG_CFG0 0x78 || return 1
	aw_wr $AW_REG_CFG1 0xeb || return 1
}

aw_blink_stop() {
	local f="$AW_RUN/stx1090-blink-$1.pid" pid

	[ -r "$f" ] || return 0
	pid=$(cat "$f" 2>/dev/null)
	[ -n "$pid" ] && kill "$pid" 2>/dev/null
	rm -f "$f"
}

aw_blink_start() {
	local name="$1" f="$AW_RUN/stx1090-blink-$1.pid" pid

	if [ -r "$f" ]; then
		pid=$(cat "$f" 2>/dev/null)
		[ -n "$pid" ] && kill -0 "$pid" 2>/dev/null && return 0
	fi
	(
		while :; do
			aw_set_led "$name" 1
			nap
			aw_set_led "$name" 0
			nap
		done
	) &
	echo $! > "$f"
}
