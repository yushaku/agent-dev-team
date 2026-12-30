# Mở rộng: role, hook, tracker, telemetry

## Role và hook là config

```mermaid
flowchart LR
    subgraph Config[".team/config.yaml"]
        R["models.roles:<br/>builder, reviewer, qc..."]
        H["hooks:<br/>report.submitted → .team/scripts/notify<br/>run.closed → pr.draft"]
    end
    D["team dispatch &lt;role&gt;"] -- "đọc role" --> R
    D --> EV(("event được ghi"))
    EV -- "sau commit" --> H
    H --> P["PR draft"]
    H --> S[".team/scripts/*"]
```

```yaml
models:
  roles:                                       # builder, reviewer, support-engineer có sẵn mặc định
    qc: { tier: fast, reviews: builder }       # thêm role = thêm dòng
hooks:                                         # key là event type (docs/data.md)
  report.submitted: [.team/scripts/notify]
  run.closed: [pr.draft, .team/scripts/run-integration]
```

- Thêm một role không cần sửa code. Đây là lý do QC không còn phải gọi `orca` trực tiếp.
- Hook là pattern **Observer**: domain phát event, subscriber là script dự án (`HookRunner`, event được truyền qua stdin dưới dạng JSON).
- Hook chạy sau commit, với cwd là main checkout, nên đường dẫn tương đối `.team/scripts/…` luôn đúng. Hook lỗi được báo ra stderr và không rollback lệnh.
- `.team/SCRIPTS.md` trở thành extension point chính thức. Script nào lặp lại ở nhiều dự án thì nâng thành adapter trong core.

## Tracker (Jizen)

Jizen chỉ tới được qua MCP của agent, còn hook là process con của `team` nên không có phiên MCP. Vì vậy tracker không phải hook: `team` suy ra các lệnh ghi còn nợ từ event (`domain/tracker.ts`), `team tracker pending` in từng lệnh MCP, Orchestrator gọi rồi ghi lại bằng `team tracker done`. Config: `skills/init-team/references/config-schema.md`.

## OpenTelemetry

Telemetry chỉ để **quan sát**. Không quyết định nào đọc lại nó, và mất telemetry thì Run vẫn chạy bình thường.

|  | SQLite (`event`) | Telemetry (`telemetry.db`) |
|---|---|---|
| Vai trò | Nguồn sự thật | Quan sát: chậm ở đâu, lỗi ở đâu |
| CLI đọc lại để quyết định | Có | Không bao giờ |
| Trả lời câu hỏi | Bao nhiêu lần, ai, khi nào | Mất bao lâu, xuyên process |

```mermaid
sequenceDiagram
    participant O as Orchestrator: team dispatch
    participant E as event (team.db)
    participant T as telemetry.db
    participant S as Worker: team submit

    O->>E: task.dispatched, trace_id=T1
    O->>T: span "team dispatch" (T1) + span con
    S->>E: đọc trace_id của dispatch
    S->>T: span "team submit" (link tới T1)
```

- Lưu vào SQLite của máy theo shape OTel (`../../telemetry/README.md`), không gửi qua mạng: plugin Orca không mở port. Exporter OTLP thêm sau được mà không đổi schema.
- Span gốc của một lệnh có span id suy ra từ trace id, nên link chỉ cần `event.trace_id`.
- Mỗi lệnh ghi một batch khi kết thúc. Ghi lỗi thì bỏ qua (fail-open).
