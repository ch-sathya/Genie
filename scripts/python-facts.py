"""Emit bounded AST observations without importing the supplied module."""
import ast
import json
import sys

tree = ast.parse(sys.stdin.buffer.read().decode("utf-8"))
rows = []
for node in ast.walk(tree):
    if isinstance(node, (ast.Import, ast.ImportFrom)):
        rows.append([node.lineno, "import", ast.unparse(node)[:1500]])
    if isinstance(node, (ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)):
        rows.append([node.lineno, "declaration", node.name])
        for decorator in node.decorator_list:
            if not isinstance(decorator, ast.Call) or not isinstance(decorator.func, ast.Attribute):
                continue
            method = decorator.func.attr.upper()
            if method in {"GET","PUT","PATCH","DELETE","POST","ROUTE"} and decorator.args:
                path = decorator.args[0]
                if isinstance(path, ast.Constant) and isinstance(path.value, str):
                    rows.append([decorator.lineno, "route candidate", method + " " + path.value[:1500]])
    if len(rows) > 3000:
        raise ValueError("Too many declarations")
print(json.dumps(sorted(rows)))
