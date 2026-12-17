'use strict';
'require view';
'require rpc';
'require ui';

var callStatus = rpc.declare({ object: 'stx1090-slot', method: 'status' });
var callPreview = rpc.declare({ object: 'stx1090-slot', method: 'preview', params: [ 'slot' ] });
var callSwitch = rpc.declare({ object: 'stx1090-slot', method: 'switch', params: [ 'slot' ] });
var callConfirm = rpc.declare({ object: 'stx1090-slot', method: 'confirm' });
var callReboot = rpc.declare({ object: 'system', method: 'reboot' });

function field(text, name) {
	var m = String(text || '').match(new RegExp('^' + name + '\\s*:\\s*(.*)$', 'm'));
	return m ? m[1].trim() : '';
}

function parse(out) {
	var boot = field(out, 'BootStatus');
	var next = boot.match(/next boot slot (\S+)/);
	var run = field(out, 'RunStatus').match(/^(\d)/);
	return {
		running: field(out, 'running slot'),
		next: next ? next[1] : '?',
		runStatus: run ? run[1] : '?',
		runText: field(out, 'RunStatus'),
		labelA: field(out, 'label A'),
		labelB: field(out, 'label B'),
		valid: /zone is valid/.test(out || '')
	};
}

var TRIAL_BANNER = '本次是从原厂试启动进来的。请先点「确认当前启动」，然后再切换到 B 槽。';
var TRIAL_ERR = '先确认本次启动，再切换。';

function zhOutput(text) {
	return String(text || '').split('\n').map(function(l) {
		return /RunStatus is [12] \(trial pending\)/.test(l) ? TRIAL_ERR + '（' + l.trim() + '）' : l;
	}).join('\n');
}

function slotName(s) {
	if (s == 'A') return 'A 槽（ImmortalWrt）';
	if (s == 'B') return 'B 槽（原厂系统）';
	return s;
}

return view.extend({
	load: function() {
		return L.resolveDefault(callStatus(), { rc: -1, output: '无法调用 stx1090-slot' });
	},

	reload: function() {
		return callStatus().then(L.bind(function(res) {
			this.res = res;
			this.renderState();
		}, this));
	},

	showOut: function(title, res, extra) {
		var body = [
			E('p', {}, (res.rc === 0 ? '命令成功（退出码 0）。' : '命令失败，退出码 ' + res.rc + '。')),
			E('pre', { 'style': 'max-height:20em;overflow:auto' }, zhOutput(res.output))
		];
		if (extra) body.push(extra);
		body.push(E('div', { 'class': 'right' }, [
			E('button', { 'class': 'btn cbi-button-neutral', 'click': ui.hideModal }, '关闭')
		]));
		ui.showModal(title, body);
	},

	doReboot: function() {
		ui.showModal('正在重启', [
			E('p', { 'class': 'spinning' }, '正在重启设备，请等待约 1–2 分钟后重新打开页面。若启动到原厂系统，网址相同（192.168.1.1），但界面不同。')
		]);
		return callReboot();
	},

	askSwitch: function(target) {
		var self = this;
		ui.showModal('正在生成预览…', [ E('p', { 'class': 'spinning' }, '请稍候') ]);
		return callPreview(target).then(function(pv) {
			var canGo = pv.rc === 0;
			var btns = [
				E('button', { 'class': 'btn cbi-button-neutral', 'click': ui.hideModal }, '取消')
			];
			if (canGo)
				btns.push(' ', E('button', {
					'class': 'btn cbi-button-negative',
					'click': function() {
						ui.showModal('正在写入…', [ E('p', { 'class': 'spinning' }, '正在写 zone 分区，请勿断电') ]);
						callSwitch(target).then(function(res) {
							self.reload();
							if (res.rc === 0) {
								self.showOut('已切换：下次启动进入 ' + slotName(target), res,
									E('div', { 'class': 'right' }, [
										E('button', { 'class': 'btn cbi-button-action important', 'click': L.bind(self.doReboot, self) }, '立即重启')
									]));
							} else {
								self.showOut('切换失败', res);
							}
						});
					}
				}, '确认切换到 ' + target + ' 槽'));
			ui.showModal('切换到 ' + slotName(target) + '？', [
				E('p', {}, canGo ? '预览（--dry-run，不写入）：' : '预览失败，不能切换：'),
				E('pre', { 'style': 'max-height:14em;overflow:auto' }, zhOutput(pv.output)),
				E('div', { 'class': 'right' }, btns)
			]);
		});
	},

	askConfirm: function() {
		var self = this;
		ui.showModal('确认当前启动？', [
			E('p', {}, '把 RunStatus 从 2（试启动，待确认）改为 0（已确认）。仅在原厂系统用试启动方式切到 A 槽后使用。'),
			E('p', {}, '同样只写 zone 分区的第一个擦除块，不碰 kernel/ubi。'),
			E('div', { 'class': 'right' }, [
				E('button', { 'class': 'btn cbi-button-neutral', 'click': ui.hideModal }, '取消'), ' ',
				E('button', {
					'class': 'btn cbi-button-action important',
					'click': function() {
						ui.showModal('正在写入…', [ E('p', { 'class': 'spinning' }, '请稍候') ]);
						callConfirm().then(function(res) {
							self.reload();
							self.showOut('确认结果', res);
						});
					}
				}, '确认')
			])
		]);
	},

	renderState: function() {
		var st = parse(this.res.output), self = this;
		var box = this.stateBox;
		var ok = this.res.rc === 0 && st.valid;
		var trial = ok && st.runStatus === '2';
		var noop = function(slot) { return ok && st.next === slot && st.runStatus === '0'; };
		var rows = [
			[ '当前运行的槽位', st.running == 'unknown' || !st.running ? '未知' : slotName(st.running) ],
			[ '下次启动的槽位', ok ? slotName(st.next) : '未知' ],
			[ 'RunStatus', st.runText || '未知' ],
			[ 'A 槽版本标签', st.labelA || '-' ],
			[ 'B 槽版本标签', st.labelB || '-' ]
		];
		var table = E('table', { 'class': 'table' }, rows.map(function(r) {
			return E('tr', { 'class': 'tr' }, [ E('td', { 'class': 'td left', 'width': '33%' }, r[0]), E('td', { 'class': 'td left' }, r[1]) ]);
		}));
		var items = [ table ];
		if (!ok)
			items.push(E('div', { 'class': 'alert-message danger' }, [
				E('p', {}, 'zone 状态无效或无法读取，已禁用切换按钮。'),
				E('pre', {}, this.res.output || '')
			]));
		if (trial)
			items.push(E('div', { 'class': 'alert-message warning' }, TRIAL_BANNER));
		if (ok && st.running !== st.next && st.running !== 'unknown')
			items.push(E('div', { 'class': 'alert-message warning' },
				'已设置下次启动进入 ' + slotName(st.next) + '，但当前仍运行在 ' + slotName(st.running) + '。需要重启才会生效。'));
		var acts = [
			E('button', {
				'class': 'btn cbi-button-action', 'disabled': (!ok || trial || noop('B')) ? '' : null,
				'click': ui.createHandlerFn(this, function() { return this.askSwitch('B'); })
			}, '切换到 B 槽（原厂）'), ' ',
			E('button', {
				'class': 'btn cbi-button-action', 'disabled': (!ok || trial || noop('A')) ? '' : null,
				'click': ui.createHandlerFn(this, function() { return this.askSwitch('A'); })
			}, '切换到 A 槽（ImmortalWrt）'), ' ',
			E('button', {
				'class': 'btn cbi-button-neutral', 'disabled': trial ? null : '',
				'click': ui.createHandlerFn(this, function() { return this.askConfirm(); })
			}, '确认当前启动（RunStatus 2→0）'), ' ',
			E('button', {
				'class': 'btn cbi-button-negative',
				'click': ui.createHandlerFn(this, function() {
					return ui.showModal('重启设备？', [
						E('p', {}, '将立即重启。若已设置下次启动为 B 槽，将进入原厂系统。'),
						E('div', { 'class': 'right' }, [
							E('button', { 'class': 'btn cbi-button-neutral', 'click': ui.hideModal }, '取消'), ' ',
							E('button', { 'class': 'btn cbi-button-negative', 'click': L.bind(self.doReboot, self) }, '重启')
						])
					]);
				})
			}, '重启设备')
		];
		items.push(E('div', { 'class': 'cbi-page-actions', 'style': 'text-align:left' }, acts));
		while (box.firstChild) box.removeChild(box.firstChild);
		items.forEach(function(i) { box.appendChild(i); });
	},

	render: function(res) {
		this.res = res;
		this.stateBox = E('div');
		this.renderState();
		return E('div', { 'class': 'cbi-map' }, [
			E('h2', {}, 'A/B 槽位切换（STX1090）'),
			E('div', { 'class': 'cbi-map-descr' },
				'A 槽 = kernel0 + ubi0（ImmortalWrt）；B 槽 = kernel1 + ubi1（原厂恢复系统）。本页通过 stx1090-slot 修改 zone 分区里的启动槽标志。'),
			E('div', { 'class': 'cbi-section' }, [ E('h3', {}, '当前状态'), this.stateBox ])
		]);
	},

	handleSave: null,
	handleSaveApply: null,
	handleReset: null
});
