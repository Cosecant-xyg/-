extends SceneTree
## 无头测试入口：godot --headless --path godot --script res://tests/run_tests.gd

const Helper = preload("res://tests/test_helper.gd")

const MODULES: Array = [
	preload("res://tests/test_combo_engine.gd"),
	preload("res://tests/test_bomb_cross.gd"),
	preload("res://tests/test_scoring.gd"),
	preload("res://tests/test_finish_trick.gd"),
	preload("res://tests/test_seats.gd"),
	preload("res://tests/test_mode_config.gd"),
	preload("res://tests/test_twelve_mode.gd"),
	preload("res://tests/test_room_flow.gd"),
	preload("res://tests/test_actions.gd"),
	preload("res://tests/test_movegen.gd"),
	preload("res://tests/test_ai.gd"),
	preload("res://tests/test_server.gd"),
]


func _init() -> void:
	var helper := Helper.new()
	for module in MODULES:
		if module == null or not module.can_instantiate():
			printerr("模块加载失败：", module)
			helper.failures += 1
			continue
		print("\n=== %s ===" % module.title())
		if module.run(helper) != true:
			printerr("模块未执行完（运行时错误会中断函数并返回 null）：", module.title())
			helper.failures += 1
	if helper.failures > 0:
		printerr("\n%d 项断言失败" % helper.failures)
		quit(1)
		return
	print("\nALL TESTS PASSED")
	quit(0)
