# Mở rộng: role, hook, telemetry

## Role và hook là config

```mermaid
flowchart LR
    subgraph Config[".team/config.yaml"]
        R["models.roles:<br/>builder, reviewer, qc..."]
        H["hooks:<br/>report.submitted → tracker.sync<br/>run.closed → pr.draft"]
    end
    D["team dispatch &lt;role&gt;"] -- "đọc role" --> R
    D --> EV(("event được ghi"))
    EV -- "sau commit" --> H
    H --> T["Tracker (Jizen / GitHub / none)"]
    H --> P["PR draft"]
    H --> S[".team/scripts/*"]
```

```yaml
models:
  roles:                                       # builder, reviewer, support-engineer có sẵn mặc định
    qc: { tier: fast, reviews: builder }       # thêm role = thêm dòng
hooks:                                         # key là event type (docs/data.md)
  report.submitted: [tracker.sync]
  run.closed: [pr.draft, .team/scripts/run-integration]
```

- Thêm một role không cần sửa code. Đây là lý do QC không còn phải gọi `orca` trực tiếp.
- Hook là pattern **Observer**: domain phát event, subscriber là adapter (`Tracker`) hoặc script dự án (`HookRunner`, event được truyền qua stdin dưới dạng JSON).
- Hook chạy sau commit, với cwd là main checkout, nên đường dẫn tương đối `.team/scripts/…` luôn đúng. Hook lỗi được báo ra stderr và không rollback lệnh.
- `.team/SCRIPTS.md` trở thành extension point chính thức. Script nào lặp lại ở nhiều dự án thì nâng thành adapter trong core.

## OpenTelemetry

Telemetry chỉ để **quan sát**. Không quyết định nào đọc lại nó, và mất telemetry thì Run vẫn chạy bình thường.

|  | SQLite (`event`) | OpenTelemetry |
|---|---|---|
| Vai trò | Nguồn sự thật | Quan sát: chậm ở đâu, lỗi ở đâu |
| CLI đọc lại để quyết định | Có | Không bao giờ |
| Trả lời câu hỏi | Bao nhiêu lần, ai, khi nào | Mất bao lâu, xuyên process |

```mermaid
sequenceDiagram
    participant O as Orchestrator: team dispatch
    participant Orca
    participant W as Worker session
    participant S as Worker: team submit
    participant C as Collector

    O->>O: span "team.dispatch" (trace T1)
    O->>Orca: tạo Task, truyền TRACEPARENT=T1 vào env/spec
    O->>C: export span (flush có timeout) rồi exit
    Orca->>W: launch worker (env có TRACEPARENT)
    W->>S: team submit
    S->>S: span "team.submit" (link tới T1)
    S->>C: export span
    Note over C: Cùng team.run_id: dispatch → submit trên một timeline
```

| Vấn đề | Cách làm |
|---|---|
| CLI chạy vài trăm ms rồi exit nên span có thể mất | `flush()` trước khi exit, timeout ngắn |
| Không có collector | Fail-open: chỉ bật khi có `OTEL_EXPORTER_OTLP_ENDPOINT`, nếu không dùng `telemetry-noop` |
| Run kéo dài nhiều ngày | Mỗi lệnh là một trace, nối với nhau bằng attribute `team.run_id`, `team.feature`, `team.ticket` và span link |
| SDK làm bundle nặng | Lazy `import()` adapter OTLP, chỉ khi đã bật |
| Nối hai thế giới | Cột `event.trace_id`: từ một dòng event mở được trace tương ứng |

## Thứ tự làm

```mermaid
flowchart LR
    A["SQLite event store<br/>(đã có)"] --> B["Retro bằng SQL:<br/>override, retry, fix round"]
    B --> C{"Còn câu hỏi về thời gian<br/>hoặc xuyên process mà SQL<br/>không trả lời được?"}
    C -- "có" --> D["Adapter OTLP cho port Telemetry"]
    C -- "chưa" --> E["Giữ telemetry-noop"]
```
