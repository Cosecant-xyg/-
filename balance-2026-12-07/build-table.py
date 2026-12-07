from pathlib import Path
import json
import csv
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

OUT = Path(__file__).resolve().parent
GREEN = "1F6D4A"
LIGHT = "E8F1EB"
GOLD = "8A6A1F"
RED = "8E2B2B"

rows = [
    {
        "id": "current",
        "label": "当前标准局",
        "note": "现状基线：动态胜利（普通2/4，独龙3/5）",
        "playerCount": 6,
        "deckCount": 3,
        "landlordCount": 2,
        "farmerHand": 25,
        "groupSize": 6,
        "landlordWin": "1 个地主标记（任一地主出完）",
        "farmerNormal": "2 / 4（动态）",
        "farmerDragon": "3 / 5（动态）",
        "showCards": "是",
        "games": 3000,
        "landlordRate": 0.8053333333333333,
        "farmerRate": 0.19466666666666665,
        "diffPp": 61.07,
        "landlordCI": "79.08% ~ 81.91%",
        "farmerCI": "18.09% ~ 20.92%",
        "normalLandlord": 0.8132387706855791,
        "dragonLandlord": 0.761904761904762,
        "avgTurns": 98.99633333333334,
        "source": "同一批 3000 局（seed 98,000,000 起）",
    },
    {
        "id": "proposal-A",
        "label": "推荐方案 A（可见）",
        "note": "农民手牌 26；每组地主牌 3；地主需 2 个标记；普通农民 3/4、独龙 4/5；保留地主看牌",
        "playerCount": 6,
        "deckCount": 3,
        "landlordCount": 2,
        "farmerHand": 26,
        "groupSize": 3,
        "landlordWin": "2 个地主标记（普通地主需两人都出完；独龙仍一人两标记）",
        "farmerNormal": "3 / 4",
        "farmerDragon": "4 / 5",
        "showCards": "是",
        "games": 3000,
        "landlordRate": 0.4786666666666667,
        "farmerRate": 0.5213333333333333,
        "diffPp": 4.27,
        "landlordCI": "46.08% ~ 49.66%",
        "farmerCI": "50.34% ~ 53.92%",
        "normalLandlord": 0.4434371304690579,
        "dragonLandlord": 0.67170626349892,
        "avgTurns": 129.299,
        "source": "同一批 3000 局（seed 98,000,000 起）",
    },
    {
        "id": "proposal-B",
        "label": "推荐方案 B（不可见）",
        "note": "同 A，但地主选组前不能查看两组地主牌，随机分配；其余参数相同",
        "playerCount": 6,
        "deckCount": 3,
        "landlordCount": 2,
        "farmerHand": 26,
        "groupSize": 3,
        "landlordWin": "2 个地主标记（普通地主需两人都出完；独龙仍一人两标记）",
        "farmerNormal": "3 / 4",
        "farmerDragon": "4 / 5",
        "showCards": "否",
        "games": 3000,
        "landlordRate": 0.482,
        "farmerRate": 0.518,
        "diffPp": 3.6,
        "landlordCI": "46.42% ~ 49.99%",
        "farmerCI": "50.01% ~ 53.59%",
        "normalLandlord": 0.4473787938510051,
        "dragonLandlord": 0.67170626349892,
        "avgTurns": 129.47066666666666,
        "source": "同一批 3000 局（seed 98,000,000 起）",
    },
    {
        "id": "scan-L2-F25",
        "label": "仅改地主胜利条件",
        "note": "地主需 2 个标记；农民仍动态 2/3",
        "playerCount": 6,
        "deckCount": 3,
        "landlordCount": 2,
        "farmerHand": 25,
        "groupSize": 6,
        "landlordWin": "2 个地主标记",
        "farmerNormal": "2 / 4（动态）",
        "farmerDragon": "3 / 5（动态）",
        "showCards": "是",
        "games": 300,
        "landlordRate": 0.427,
        "farmerRate": 0.573,
        "diffPp": 14.6,
        "landlordCI": "",
        "farmerCI": "",
        "normalLandlord": None,
        "dragonLandlord": None,
        "avgTurns": 121,
        "source": "300 局扫描（seed 95,000,000 起）",
    },
    {
        "id": "scan-F26-L1",
        "label": "仅改农民手牌",
        "note": "农民 26 张，地主组 3 张；地主仍 1 标记，农民动态 2/3",
        "playerCount": 6,
        "deckCount": 3,
        "landlordCount": 2,
        "farmerHand": 26,
        "groupSize": 3,
        "landlordWin": "1 个地主标记",
        "farmerNormal": "2 / 4（动态）",
        "farmerDragon": "3 / 5（动态）",
        "showCards": "是",
        "games": 300,
        "landlordRate": 0.633,
        "farmerRate": 0.367,
        "diffPp": 26.6,
        "landlordCI": "",
        "farmerCI": "",
        "normalLandlord": None,
        "dragonLandlord": None,
        "avgTurns": 104,
        "source": "300 局扫描（seed 95,000,000 起）",
    },
    {
        "id": "scan-F26-L2-W3",
        "label": "手牌26 + 地主2标记 + 农民统一3",
        "note": "普通/独龙农民都需要 3 人；差 17.4pp，仍偏农民",
        "playerCount": 6,
        "deckCount": 3,
        "landlordCount": 2,
        "farmerHand": 26,
        "groupSize": 3,
        "landlordWin": "2 个地主标记",
        "farmerNormal": "3 / 4",
        "farmerDragon": "3 / 5",
        "showCards": "是",
        "games": 300,
        "landlordRate": 0.413,
        "farmerRate": 0.587,
        "diffPp": 17.4,
        "landlordCI": "",
        "farmerCI": "",
        "normalLandlord": None,
        "dragonLandlord": None,
        "avgTurns": 128,
        "source": "300 局扫描（seed 96,000,000 起）",
    },
    {
        "id": "scan-F26-L2-W4",
        "label": "手牌26 + 地主2标记 + 农民统一4",
        "note": "普通/独龙农民都需要 4 人；差 41.4pp，偏地主",
        "playerCount": 6,
        "deckCount": 3,
        "landlordCount": 2,
        "farmerHand": 26,
        "groupSize": 3,
        "landlordWin": "2 个地主标记",
        "farmerNormal": "4 / 4",
        "farmerDragon": "4 / 5",
        "showCards": "是",
        "games": 300,
        "landlordRate": 0.707,
        "farmerRate": 0.293,
        "diffPp": 41.4,
        "landlordCI": "",
        "farmerCI": "",
        "normalLandlord": None,
        "dragonLandlord": None,
        "avgTurns": 133,
        "source": "300 局扫描（seed 96,000,000 起）",
    },
    {
        "id": "scan-hidden-F25",
        "label": "仅关闭地主看牌",
        "note": "手牌25、地主1标记、动态农民；关闭看牌",
        "playerCount": 6,
        "deckCount": 3,
        "landlordCount": 2,
        "farmerHand": 25,
        "groupSize": 6,
        "landlordWin": "1 个地主标记",
        "farmerNormal": "2 / 4（动态）",
        "farmerDragon": "3 / 5（动态）",
        "showCards": "否",
        "games": 300,
        "landlordRate": 0.77,
        "farmerRate": 0.23,
        "diffPp": 54.0,
        "landlordCI": "",
        "farmerCI": "",
        "normalLandlord": None,
        "dragonLandlord": None,
        "avgTurns": 106,
        "source": "300 局扫描（seed 95,000,000 起）",
    },
]

# 按牌数守恒校验
for row in rows:
    assert row["playerCount"] == 6
    assert row["deckCount"] == 3
    assert row["landlordCount"] == 2
    assert row["groupSize"] == 81 - 3 * row["farmerHand"]
    assert 6 * row["farmerHand"] + 2 * row["groupSize"] == 162

wb = Workbook()
ws = wb.active
ws.title = "配置方案对比"

headers = [
    "方案 ID", "方案名称", "说明", "人数", "副数", "地主数", "农民手牌数",
    "每组地主牌数", "总牌数校验", "地主胜利条件", "农民胜利条件（普通）",
    "农民胜利条件（独龙）", "地主选组前可见地主牌", "模拟局数",
    "地主胜率", "农民胜率", "差值（百分点）", "地主 95% CI", "农民 95% CI",
    "普通局地主胜率", "独龙局地主胜率", "平均回合", "数据来源",
]
ws.append(headers)
for cell in ws[1]:
    cell.font = Font(bold=True, color="FFFFFF")
    cell.fill = PatternFill("solid", fgColor=GREEN)
    cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

for row in rows:
    ws.append([
        row["id"], row["label"], row["note"], row["playerCount"], row["deckCount"],
        row["landlordCount"], row["farmerHand"], row["groupSize"],
        f"{6 * row['farmerHand'] + 2 * row['groupSize']} / 162",
        row["landlordWin"], row["farmerNormal"], row["farmerDragon"], row["showCards"],
        row["games"], row["landlordRate"], row["farmerRate"], row["diffPp"],
        row["landlordCI"], row["farmerCI"],
        row["normalLandlord"] if row["normalLandlord"] is not None else "",
        row["dragonLandlord"] if row["dragonLandlord"] is not None else "",
        row["avgTurns"], row["source"],
    ])

for row_idx, row in enumerate(rows, start=2):
    if row["id"] in ("current",):
        fill = PatternFill("solid", fgColor="F2F2F2")
    elif row["id"].startswith("proposal"):
        fill = PatternFill("solid", fgColor=LIGHT)
    else:
        fill = None
    for col_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=row_idx, column=col_idx)
        cell.alignment = Alignment(vertical="top", wrap_text=True)
        if fill:
            cell.fill = fill
    ws.cell(row=row_idx, column=15).number_format = "0.00%"
    ws.cell(row=row_idx, column=16).number_format = "0.00%"
    ws.cell(row=row_idx, column=17).number_format = "0.00"
    if row["normalLandlord"] is not None:
        ws.cell(row=row_idx, column=20).number_format = "0.00%"
    if row["dragonLandlord"] is not None:
        ws.cell(row=row_idx, column=21).number_format = "0.00%"
    ws.cell(row=row_idx, column=22).number_format = "0.0"
    if abs(row["diffPp"]) <= 10:
        ws.cell(row=row_idx, column=17).font = Font(bold=True, color=GREEN)
        ws.cell(row=row_idx, column=1).font = Font(bold=True, color=GREEN)

widths = [13, 26, 40, 7, 7, 7, 12, 13, 14, 44, 24, 24, 22, 10, 11, 11, 15, 18, 18, 17, 17, 10, 34]
for idx, width in enumerate(widths, start=1):
    ws.column_dimensions[get_column_letter(idx)].width = width
ws.freeze_panes = "A2"
ws.auto_filter.ref = f"A1:W{ws.max_row}"
ws.row_dimensions[1].height = 44

# 参数说明
ws2 = wb.create_sheet("参数说明")
ws2.append(["参数", "含义", "本方案/测试范围", "备注"])
for cell in ws2[1]:
    cell.font = Font(bold=True, color="FFFFFF")
    cell.fill = PatternFill("solid", fgColor=GOLD)
    cell.alignment = Alignment(horizontal="center")
notes = [
    ("人数", "玩家数", "固定 6", "禁止改"),
    ("牌副数", "牌堆副数", "固定 3", "禁止改"),
    ("地主数", "地主标记数", "固定 2", "禁止改"),
    ("农民手牌数 F", "每名非地主初始手牌", "26（推荐）；测试 20~26", "F 必须 1~26 且 G>0"),
    ("每组地主牌数 G", "两组地主牌的每组张数，推导值", "G = 81 - 3F；F=26 → G=3", "6F + 2G = 162"),
    ("地主胜利条件", "地主已出完的标记数和达到多少", "1（现状）或 2（推荐）", "普通局 2=两个地主都出完；独龙一人持2标记"),
    ("农民胜利条件（普通）", "普通双地主局（4 农民）需要出完的农民数", "2（现状）或 3/4（推荐 3）", "4 农民局"),
    ("农民胜利条件（独龙）", "独龙局（5 农民）需要出完的农民数", "3（现状）或 4（推荐 4）", "5 农民局"),
    ("地主选组前查看地主牌", "是否允许地主选组前看到两组地主牌", "是（推荐）/ 否", "否=随机分配两组"),
]
for item in notes:
    ws2.append(item)
for row_idx in range(2, ws2.max_row + 1):
    for col_idx in range(1, 5):
        ws2.cell(row=row_idx, column=col_idx).alignment = Alignment(vertical="top", wrap_text=True)
for idx, width in enumerate([24, 44, 38, 48], start=1):
    ws2.column_dimensions[get_column_letter(idx)].width = width
ws2.freeze_panes = "A2"

# 方法与结论
ws3 = wb.create_sheet("模拟方法与结论")
ws3["A1"] = "标准局面平衡性模拟（仅配置参数）"
ws3["A1"].font = Font(bold=True, size=14, color=GREEN)
lines = [
    ("", ""),
    ("固定条件", "6 人 / 3 副牌 / 2 个地主标记；未改牌副数、地主数、牌型或计分框架。"),
    ("AI", "使用 MFL AI v3（记牌器特征 + 地主/农民分开价值模型）；双方均为同一最终 AI。"),
    ("模拟", "推荐方案与现状使用同一批 3000 局种子（98,000,000 起）；置信区间为 Wilson 95%。"),
    ("总牌数", "6F + 2G = 162，G = 81 - 3F；F=26→G=3。"),
    ("推荐结论", "方案 A：地主 47.87% / 农民 52.13%，差值 4.27pp（≤10pp），保留地主选组前可见。"),
    ("备选结论", "方案 B（不可见）：地主 48.20% / 农民 51.80%，差值 3.60pp。"),
    ("现状对照", "同一批种子现状：地主 80.53% / 农民 19.47%；10,000 局 v3 基线为 78.73% / 21.27%。"),
    ("注意", "独龙局地主仍 67.17% 偏强；总体平衡来自普通局农民 55.66%。"),
    ("注意", "以上为 AI 自博弈，不是人类对局；最终平衡仍需真人验收。"),
    ("未改动", "主项目文件未修改；本文件夹是独立配置实验包，供同步/评审。"),
]
r = 2
for key, value in lines:
    ws3.cell(row=r, column=1, value=key).font = Font(bold=True)
    ws3.cell(row=r, column=2, value=value).alignment = Alignment(vertical="top", wrap_text=True)
    r += 1
ws3.column_dimensions["A"].width = 18
ws3.column_dimensions["B"].width = 110

wb.save(OUT / "config-table.xlsx")

# CSV 便于 diff/同步
with (OUT / "config-table.csv").open("w", encoding="utf-8-sig", newline="") as handle:
    writer = csv.writer(handle)
    writer.writerow(headers)
    for row in rows:
        writer.writerow([
            row["id"], row["label"], row["note"], row["playerCount"], row["deckCount"],
            row["landlordCount"], row["farmerHand"], row["groupSize"],
            f"{6 * row['farmerHand'] + 2 * row['groupSize']} / 162",
            row["landlordWin"], row["farmerNormal"], row["farmerDragon"], row["showCards"],
            row["games"], row["landlordRate"], row["farmerRate"], row["diffPp"],
            row["landlordCI"], row["farmerCI"],
            row["normalLandlord"], row["dragonLandlord"], row["avgTurns"], row["source"],
        ])

# JSON 配置（给其它 agent 读取）
configs = {
    "fixed": {"playerCount": 6, "deckCount": 3, "landlordCount": 2},
    "current": {
        "farmerHand": 25, "groupSize": 6, "landlordWinNeed": 1,
        "farmerWinMode": "dynamic", "showLandlordCards": True,
    },
    "proposalA": {
        "id": "proposal-A",
        "farmerHand": 26, "groupSize": 3, "landlordWinNeed": 2,
        "farmerWinMode": "split", "farmerWinNormal": 3, "farmerWinDragon": 4,
        "showLandlordCards": True,
        "expected": {"landlordRate": 0.4786666666666667, "farmerRate": 0.5213333333333333, "diffPp": 4.27},
    },
    "proposalB": {
        "id": "proposal-B",
        "farmerHand": 26, "groupSize": 3, "landlordWinNeed": 2,
        "farmerWinMode": "split", "farmerWinNormal": 3, "farmerWinDragon": 4,
        "showLandlordCards": False,
        "expected": {"landlordRate": 0.482, "farmerRate": 0.518, "diffPp": 3.6},
    },
    "note": "只改配置；不改变牌副数 3、地主数 2、牌型/计分框架。",
}
(OUT / "configs.json").write_text(json.dumps(configs, ensure_ascii=False, indent=2), encoding="utf-8")
(OUT / "final-results.json").write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")

print("written", OUT / "config-table.xlsx")
print("rows", len(rows))
