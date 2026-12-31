# Policy thay cho refusal

**Mechanism** gồm ghi event, tạo Task, dispatch, mở gate. Các thao tác này luôn chạy được với mọi thứ tự hợp lý về dữ liệu.

**Policy** là luật về thứ tự hoặc lựa chọn, ví dụ reviewer phải ở tier cao hơn builder, gate1 trước Task, hay chưa có reviewer cho ticket. Mỗi policy là một object:

```ts
type Policy<Input> = {
  id: string;                       // dùng cho --override và config
  severity: 'warn' | 'deny';        // mặc định của policy
  check(snapshot, input): { message; fix } | undefined;
};
```

## Đánh giá

```mermaid
flowchart TD
    A["Lệnh tới"] --> B["Chạy từng policy của use case"]
    B --> S{"Severity<br/>(config.policies[id] ?? mặc định)"}
    S -- "off" --> R["Chạy Plan"]
    S -- "warn" --> W["In cảnh báo + cách sửa"] --> R
    S -- "deny" --> D{"--override id<br/>--because '...'?"}
    D -- "không" --> X["Dừng (exit 1), in cách sửa<br/>và cú pháp override"]
    D -- "có" --> L["Ghi event policy.overridden + lý do"] --> R
    L -. "retro đọc lại" .-> Retro["SQL trên bảng event"]
```

## Quy tắc chọn severity

- `deny` chỉ dùng khi đi tiếp sẽ hỏng Run hoặc worktree, hoặc vượt giới hạn số agent dự án đã đặt, ví dụ close khi worker vẫn đang ghi vào worktree, hoặc dispatch khi worktree của ticket còn một Task đang chạy (`one-task-per-ticket`: mỗi worktree một worker) hay đã đủ `flow.max_concurrent_agents` Task (`max-concurrent-agents`, đếm mọi Task chưa report và chưa kết thúc, kể cả Task đã bị thay).
- Còn lại là `warn`, ví dụ `tracker-pending` (close khi còn lệnh ghi tracker chưa làm). Mọi ca thật trong [problems.md](problems.md) (gate1 chưa có Task, reviewer cùng tier, accept khi có Task local-test) đều là `warn`.
- Dự án tự nới hoặc siết trong `.team/config.yaml`:

```yaml
policies:
  reviewer-tier-above: warn
  gate-open-once: off
```

## Vì sao

Mỗi refusal không cần thiết đẩy Orchestrator ra ngoài tool. Khi đó tool mất dấu, state lệch, và lệnh sau lỗi tiếp. Policy `warn` giữ Orchestrator ở trong tool, còn override có lý do biến mỗi lần đi ngoài luật thành dữ liệu cho retro. Policy nào bị override nhiều là policy sai, cần nới.

## Dấu hiệu sắp quay lại mô hình cũ

Thêm một refusal để canh một trạng thái lẽ ra không được tồn tại, thêm flag thứ hai cho một ca đặc biệt, thêm bước "bind/restore" sau sự kiện. Gặp một trong các dấu hiệu này thì dừng lại, tìm giả định sai trong model và sửa từ gốc.
