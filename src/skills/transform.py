"""Closed set of data operators. No generated source is evaluated."""
import json
import operator

with open("job.json", encoding="utf8") as file:
    job = json.load(file)
ops = {"eq": operator.eq, "gt": operator.gt, "lt": operator.lt,
       "multiply": operator.mul, "add": operator.add, "divide": operator.truediv}


def apply(rows):
    for step in job["steps"]:
        op, key = step["op"], step["field"]
        if op in ("gt", "lt", "eq"):
            rows = [r for r in rows if ops[op](r[key], step["value"])]
        elif op == "sort":
            rows = sorted(rows, key=lambda r: r[key], reverse=step["descending"])
        elif op == "select":
            rows = [{k: r[k] for k in step["fields"]} for r in rows]
        elif op in ("sum", "count"):
            groups = {}
            for r in rows:
                group = r[step["by"]]
                groups[group] = groups.get(group, 0) + (1 if op == "count" else float(r[key]))
            rows = [{step["by"]: k, step["as"]: v} for k, v in groups.items()]
        elif op == "rename":
            for r in rows:
                r[step["as"]] = r.pop(key)
        else:
            for r in rows:
                val = r[step["by"]] if step["by"] else step["value"]
                r[step["as"]] = ops[op](float(r[key]), float(val))
        if len(json.dumps(rows, allow_nan=False)) > 1000000:
            raise ValueError("Row budget exceeded")
    return rows


print(json.dumps([apply(rows) for rows in job["inputs"]], allow_nan=False))
