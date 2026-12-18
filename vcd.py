"""Small streaming tokenizer and indexer for digital VCD files."""
import re

MAX_TIME = (1 << 53) - 1   # Exact integer ticks in the browser
MAX_EVENTS = 2_000_000
MAX_SIGNALS = 100_000


def _tokens(stream):
    for line in stream:
        yield from line.split()


def _directive(tokens):
    fields = []
    for word in tokens:
        if word == "$end":
            return fields
        fields.append(word)
    raise ValueError("VCD 指令缺少 $end")


def parse_vcd(stream):
    """Return hierarchical definitions and sparse changes shared by aliases."""
    tokens = _tokens(stream)
    stack, signals, traces, widths = [], [], {}, {}
    paths = set()
    scale = "1 tick"
    for word in tokens:
        fields = _directive(tokens)
        if word == "$scope" and len(fields) >= 2:
            stack.append(fields[1])
        elif word == "$upscope" and stack:
            stack.pop()
        elif word == "$timescale":
            match = re.fullmatch(r"(\d+)([munpf]?s)", "".join(fields), re.I)
            if not match or int(match[1]) == 0:
                raise ValueError("无法识别 $timescale")
            scale = match[1] + " " + match[2].lower()
        elif word == "$var":
            if len(fields) < 4 or not fields[1].isdigit():
                raise ValueError("无效的 $var 声明")
            kind, size, code, name = fields[:4]
            width = int(size)
            if not 1 <= width <= 65536 or len(signals) >= MAX_SIGNALS:
                raise ValueError("信号位宽或信号数量超出限制")
            suffix = "".join(fields[4:])
            if suffix and ":" not in suffix:
                name += suffix
            path = ".".join(stack + [name])
            if path in paths and ":" in suffix:
                path += suffix
            if path in paths:
                raise ValueError("重复的信号路径 " + path)
            paths.add(path)
            signals.append(dict(path=path, scope=stack.copy(), name=name,
                                width=width, code=code, kind=kind))
            traces.setdefault(code, [])
            widths[code] = width
        elif word == "$enddefinitions":
            break
        elif not word.startswith("$"):
            raise ValueError("VCD 文件头无效")
    else:
        raise ValueError("未找到 $enddefinitions")
    if not signals:
        raise ValueError("VCD 中没有信号声明")

    time = count = 0
    for word in tokens:
        first = word[0].lower()
        if first == "#":
            if not word[1:].isdigit() or not time <= int(word[1:]) <= MAX_TIME:
                raise ValueError("时间戳倒退或超出精确范围")
            time = int(word[1:])
            continue
        if first == "$":
            if word not in ("$end", "$dumpvars", "$dumpon", "$dumpoff", "$dumpall"):
                _directive(tokens)
            continue
        if first in "01xz":
            value, code = first, word[1:]
        elif first in "brs":
            value, code = word[1:], next(tokens, None)
            if first == "b":
                if not re.fullmatch("[01xXzZ]+", value):
                    raise ValueError("向量包含无效的数字")
                value = value.lower()
            else:
                value = first + value
        else:
            raise ValueError("不支持的值变化记录 " + word[:48])
        if code not in traces:
            raise ValueError("值变化缺少有效的信号标识符")
        if first not in "rs" and len(value) > widths[code]:
            raise ValueError("信号值超出声明位宽")
        changes = traces[code]
        if changes and changes[-1][0] == time:
            changes[-1][1] = value
        elif not changes or changes[-1][1] != value:
            changes.append([time, value])
            count += 1
            if count > MAX_EVENTS:
                raise ValueError("变化记录过多，请缩短仿真时间或减少 dump 信号")
    if not count:
        raise ValueError("VCD 中没有值变化记录")
    return dict(scale=scale, end=time, signals=signals, traces=traces)
