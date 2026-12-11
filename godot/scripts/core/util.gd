extends RefCounted
## 移植辅助函数。

## JS 的 Array.prototype.sort 是稳定排序，GDScript 的 sort_custom 不是。
## cmp 返回负数 / 0 / 正数，语义与 JS 的比较函数一致。
static func stable_sort(arr: Array, cmp: Callable) -> void:
	var decorated: Array = []
	for index in arr.size():
		decorated.append([arr[index], index])
	decorated.sort_custom(func(left: Array, right: Array) -> bool:
		var result = cmp.call(left[0], right[0])
		if result != 0:
			return result < 0
		return left[1] < right[1])
	for index in decorated.size():
		arr[index] = decorated[index][0]


static func filled(size: int, value = null) -> Array:
	var arr: Array = []
	arr.resize(size)
	arr.fill(value)
	return arr


## JS 的 `a ?? b`：只有 null / undefined 才回退，空数组、0、"" 都不回退。
static func default(value, fallback):
	if value == null:
		return fallback
	return value


static func is_number(value) -> bool:
	var type := typeof(value)
	return type == TYPE_INT or type == TYPE_FLOAT


## JS 的 `x || 0`（数值版）：null / undefined 归零，其余按数值返回。
## 注意 GDScript 的 `or` 是布尔运算符，不能用来取值合并。
static func num(value, fallback: float = 0.0) -> float:
	if value == null:
		return fallback
	return float(value)


static func is_int(value) -> bool:
	return typeof(value) == TYPE_INT
