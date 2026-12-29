# Dữ liệu

## Mỗi loại dữ liệu có đúng một chủ

```mermaid
flowchart LR
    subgraph Orca["Orca làm chủ"]
        O1["Run"]
        O2["Task + status"]
        O3["Dispatch / worker"]
    end
    subgraph Team["team làm chủ (bảng event)"]
        T1["Gate mở / PO trả lời"]
        T2["Ticket ↔ Task"]
        T3["Verdict review, round"]
        T4["Override + lý do"]
    end
    subgraph Git["Git làm chủ"]
        G1["branch, commit, worktree"]
    end
    CLI(["team CLI"])
    CLI -- "chỉ ĐỌC, không copy" --> Orca
    CLI -- "chỉ ĐỌC" --> Git
    CLI -- "GHI append-only" --> Team
```

CLI cũ lưu status Task ở cả Orca lẫn `run.json`, nên lúc nào cũng phải đồng bộ hai bên. Thiết kế mới không có dữ liệu trùng: status Task chỉ có ở Orca, gate chỉ có trong bảng `event`. Không còn bind hay restore.

## Event store SQLite

```mermaid
erDiagram
    EVENT {
        int    seq PK "tăng dần; không UPDATE, không DELETE"
        text   feature
        text   run_id "'-' khi chưa có Run"
        text   type "gate.opened, task.dispatched, ..."
        int    v "version schema của type"
        text   actor "orchestrator | worker | po"
        text   data "JSON"
        text   trace_id "nối sang telemetry"
        text   at "ISO time"
    }
```

- **Vị trí:** `$(git rev-parse --git-common-dir)/team/team.db`. Mọi worktree dùng chung một DB, git không track nó, nên không cần `.gitignore` và không có conflict khi merge.
- **Append-only:** trigger SQLite chặn `UPDATE` và `DELETE`.
- **Đồng thời:** WAL, `busy_timeout = 10000`, mỗi lệnh chạy trong một `BEGIN IMMEDIATE`.
- **Projection:** khi cần truy vấn nhanh (ví dụ `projection_tickets`), thêm bảng dẫn xuất được build lại từ `event`. Chỉ bảng `event` là nguồn sự thật.

Lý do chọn SQLite thay cho JSON:

| Vấn đề | JSON (`run.json`) | SQLite |
|---|---|---|
| Nhiều builder `submit` cùng lúc | Tự viết lock | Transaction có sẵn |
| Retro đếm tay | Đọc file, đếm tay | Một câu SQL |
| Lưu vết lịch sử | Ghi đè, mất lịch sử | Append-only |

Ví dụ retro:

```sql
SELECT json_extract(data, '$.policy') AS policy, count(*) FROM event
WHERE type = 'policy.overridden' GROUP BY 1;   -- policy bị override nhiều → nới nó
```

## State là fold của các event

```mermaid
flowchart LR
    E1["v1: gate.opened"] --> U["upcast()<br/>v1 → v2 …"]
    E2["v1: task.dispatched"] --> U
    E3["v2: report.submitted"] --> U
    U --> F["fold()"]
    F --> S["RunState<br/>{stage, gates, tickets, overrides}"]
    S --> N["nextStep()"]
```

- Đổi shape của một event: tăng `v` và thêm upcaster vào `domain/upcast.ts`, tại `[type][v cũ]`. Dòng cũ vẫn đọc được mãi. Lỗi kiểu "recorded before the current CLI format" không thể xảy ra nữa.
- Viết lại cả CLI: bản mới chỉ cần đọc được bảng `event`.

## Lưu ý

- **Sandbox của worker** có thể không được ghi ra ngoài worktree. Thư mục `.git` chung thường ghi được, vì worker vẫn commit. Nếu sandbox chặn, worker báo qua Orca (`worker_done`), và lệnh của Orchestrator ghi event thay.
- **Lưu vết trong git:** nếu cần, export ra markdown hoặc jsonl khi close. Không commit file `.db`.
