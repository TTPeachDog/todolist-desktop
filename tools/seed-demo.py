"""给 release/TodoList.data.json 写一份演示数据（日期相对当前时间）。"""
import json
import os
from datetime import datetime, timedelta

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "release")
os.makedirs(BASE, exist_ok=True)

now = datetime.now()


def at(h, m, day_offset=0):
    d = now + timedelta(days=day_offset)
    return d.replace(hour=h, minute=m, second=0, microsecond=0)


def fmt(d):
    return d.strftime("%Y-%m-%dT%H:%M")


def task(i, title, note, status, cat, due, remind=10):
    return {
        "id": f"demo{i}",
        "title": title,
        "note": note,
        "status": status,
        "categoryId": cat,
        "dueAt": fmt(due) if due else None,
        "remindBefore": remind,
        "order": i,
        "createdAt": now.isoformat(),
        "updatedAt": now.isoformat(),
        "remindedAt": None,
        "parentId": None,
    }


_sub_seq = 0


def sub(parent_id, title, status, due):
    global _sub_seq
    _sub_seq += 1
    return {
        "id": f"sub{_sub_seq}",
        "title": title,
        "note": "",
        "status": status,
        "categoryId": "c1",
        "dueAt": fmt(due) if due else None,
        "remindBefore": 10,
        "order": _sub_seq,
        "createdAt": now.isoformat(),
        "updatedAt": now.isoformat(),
        "remindedAt": None,
        "parentId": parent_id,
    }


data = {
    "version": 1,
    "tasks": [
        task(0, "整理季度复盘文档", "把 Q4 的数据补进模板，重点写失败项目的原因", "doing", "c1", at(18, 30), 30),
        task(1, "给妈妈打电话", "", "todo", "c2", at(21, 0)),
        task(2, "看完《重构》第 6 章", "记下 3 个可以落地的重构手法", "todo", "c3", at(10, 30, 1)),
        task(3, "交房租", "", "todo", "c2", at(10, 30, -1), 0),
        task(4, "整理书桌和线材", "", "done", "c2", None),
        task(5, "预约牙医复诊", "上次说要三个月后复查", "todo", "c2", at(15, 0, 3), 60),
        sub("demo0", "导出 Q4 原始数据", "done", at(9, 0)),
        sub("demo0", "补写失败项目的原因", "todo", at(15, 0)),
        sub("demo0", "和设计对一遍图表配色", "todo", at(19, 0)),
        sub("demo0", "发给组长预审", "todo", at(20, 0)),
        sub("demo0", "定稿并归档", "todo", at(21, 0)),
        sub("demo3", "确认本季度水电费", "todo", at(9, 30, -1)),
        sub("demo3", "转账给房东", "todo", at(10, 0, -1)),
        sub("demo2", "读完第 5 节", "done", at(10, 0, 1)),
        sub("demo2", "记下 3 个重构手法", "todo", at(11, 0, 1)),
    ],
    "categories": [
        {"id": "c1", "name": "工作", "color": "#007aff"},
        {"id": "c2", "name": "生活", "color": "#ff9500"},
        {"id": "c3", "name": "学习", "color": "#af52de"},
    ],
    "settings": {
        "defaultRemindBefore": 10,
        "digestEnabled": True,
        "digestTime": "09:00",
        "hideCompleted": False,
        "autoHideEdge": True,
        "window": None,
        "digestLast": None,
    },
}

path = os.path.join(BASE, "TodoList.data.json")
with open(path, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=2)
print("seeded", path, "tasks:", len(data["tasks"]))
