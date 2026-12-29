# Thiết kế `team` CLI

Tài liệu thiết kế của `packages/cli`: vì sao viết lại, kiến trúc, và các quyết định. Quy tắc ngắn cho agent nằm ở `../README.md`. Thư mục này giải thích lý do đằng sau các quy tắc đó.

| Tài liệu | Nội dung |
|---|---|
| [problems.md](problems.md) | Vấn đề thật từ các phiên Orchestrator, gốc rễ, và quyết định thiết kế tương ứng |
| [architecture.md](architecture.md) | Các lớp, luồng một lệnh, luật import, bố cục thư mục |
| [data.md](data.md) | Thiết kế DB: bảng `event`, các event type, md hay SQLite |
| [db/](db/) | Sơ đồ DB (archify). Nguồn là `event-db.archify.json`; sửa nguồn rồi tạo lại `event-db.html` và `event-db.svg` (lệnh ở dưới) |
| [orca-contract.md](orca-contract.md) | Lệnh Orca `team` dùng, những gì đã kiểm chứng bằng spike và hệ quả cho thiết kế |
| [policies.md](policies.md) | Policy thay cho refusal: warn, deny, override |
| [lifecycle.md](lifecycle.md) | Vòng đời Run và `team next` |
| [extensions.md](extensions.md) | Role và hook bằng config, tracker, script dự án, OpenTelemetry |

## Tóm tắt một dòng cho mỗi quyết định

1. Lệnh không nhớ session: mỗi lần chạy tự tìm worktree, feature, Run.
2. Mỗi loại dữ liệu có đúng một chủ: Orca, Git, hoặc event log của `team`.
3. Luật thứ tự và lựa chọn là policy `warn`; `deny` chỉ khi đi tiếp sẽ hỏng dữ liệu, và luôn override được kèm lý do.
4. Event chỉ ghi thêm, có version; đổi format bằng upcaster.
5. Domain và use case là logic thuần; I/O đi qua port.
6. Effect Git dùng lại thứ đã có; effect Orca được event đã ghi chặn tạo trùng.
7. Role, policy, hook là config; tích hợp chạy sau commit.
8. Telemetry chỉ để quan sát; không quyết định nào đọc lại nó.

## Thứ được giữ khi viết lại

Bề mặt CLI (lệnh, flag, output, refusal) và bảng `event` cùng các event type. Mọi thứ khác thay tự do.

## Tạo lại sơ đồ DB

Từ `packages/cli/docs/db/`, sau khi sửa `event-db.archify.json`:

```sh
A=~/.agents/skills/archify/bin
node $A/archify.mjs finalize erd event-db.archify.json event-db.html --quality showcase
node $A/export-svg.mjs event-db.html event-db.svg light
rm -f event-db.{browser-check,delivery,finalize-summary,finalize}.json  # receipts, not kept
```

Sơ đồ phải khớp với `domain/event-data.ts` và bảng type trong `data.md`.
