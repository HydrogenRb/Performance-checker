"""Generate deterministic, illustrative five-stage pipeline data."""
from pathlib import Path

stages = [
    ("fetch", "if_pc", 32, "if_valid"),
    ("decode", "id_instr", 32, "id_ready"),
    ("execute", "ex_result", 32, "ex_valid"),
    ("memory", "mem_addr", 32, "mem_we"),
    ("writeback", "wb_data", 32, "wb_en"),
]
lines = ["$timescale 1 ns $end", "$scope module tb_cpu $end",
         "$var wire 1 ! clk $end", "$var wire 1 ~ rst_n $end",
         "$scope module dut $end"]
for i, (scope, bus, width, flag) in enumerate(stages):
    lines.extend([f"$scope module {scope} $end", f"$var wire {width} a{i} {bus} [31:0] $end",
                  f"$var wire 1 f{i} {flag} $end", "$upscope $end"])
lines.extend(["$var wire 4 d fifo_depth [3:0] $end", "$var wire 1 h stall $end",
              "$upscope $end", "$upscope $end", "$enddefinitions $end"])
instructions = [0x00a00513, 0x00452583, 0x00b50633, 0x00860693, 0x00d52823, 0x00170713]
values = [3, 9, 5, 13, 11, 4, 7, 2, 10, 6, 14, 8, 12, 1, 5, 8, 2, 15, 9, 7, 12]
n = 0
for t in range(0, 201, 5):
    lines.extend([f"#{t}", f"{(t//5)%2}!"])
    if t % 10:
        continue
    stall = t in (60, 140)
    if t and not stall:
        n += 1
    buses = [0x1000 + n * 4, instructions[(n-1) % 6], 4 * values[n],
             0x8000 + 4 * values[n-1], 4 * values[n-2]]
    lines.extend([f"{int(t>0)}~", f"{int(stall)}h", f"b{values[t//10]:b} d"])
    for i, bus in enumerate(buses):
        bits = f"{bus:b}" if n >= i else "x"
        valid = n >= i and not stall and (i != 3 or n % 3 == 0)
        lines.extend([f"b{bits} a{i}", f"{int(valid)}f{i}"])
Path(__file__).with_name("pipeline.vcd").write_text("\n".join(lines) + "\n", encoding="ascii")
