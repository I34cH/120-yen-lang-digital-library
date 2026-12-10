import { formatShortDate } from "../catalog/documentDetailApi.js";

const ROLE_LABELS = { librarian: "Thủ thư", admin: "Quản trị viên" };

export default function AdminSectionTables({
  section,
  items,
  currentUserId,
  busyKey,
  policyDrafts,
  onChangePolicy,
  onSavePolicy,
  onAskToggleStaff,
  onAskMerge,
}) {
  if (section === "nhan-vien") {
    return (
      <div className="report-table-wrap">
        <table className="report-table">
          <thead>
            <tr>
              <th>Nhân viên</th>
              <th>Vai trò</th>
              <th>Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {items.map((m) => (
              <tr key={m.id}>
                <td><strong>{m.full_name}</strong><div>{m.email}</div></td>
                <td><span className="bo-pill">{ROLE_LABELS[m.role] || m.role}</span></td>
                <td>
                  <span className={`bo-pill ${m.is_active ? "bo-pill--ok" : "bo-pill--danger"}`}>
                    {m.is_active ? "Đang hoạt động" : "Đã khoá"}
                  </span>
                </td>
                <td>
                  <button
                    type="button"
                    className="desk-sm-btn"
                    disabled={Boolean(busyKey) || m.id === currentUserId}
                    onClick={() => onAskToggleStaff(m)}
                  >
                    {m.id === currentUserId ? "Tài khoản hiện tại" : m.is_active ? "Khoá" : "Mở khoá"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (section === "chinh-sach") {
    return (
      <div className="report-table-wrap">
        <table className="report-table">
          <thead>
            <tr>
              <th>Loại bạn đọc</th>
              <th className="num">Tối đa (cuốn)</th>
              <th className="num">Hạn mượn (ngày)</th>
              <th className="num">Lần gia hạn</th>
              <th className="num">Phạt/ngày (VNĐ)</th>
              <th className="num">Trần nợ (VNĐ)</th>
              <th>Lưu</th>
            </tr>
          </thead>
          <tbody>
            {items.map((row) => {
              const draft = policyDrafts[row.id] || row;
              return (
                <tr key={row.id}>
                  <td><strong>{row.name}</strong></td>
                  <td className="num"><input className="bo-inline-input" type="number" min="1" value={draft.max_items ?? 0} onChange={(e) => onChangePolicy(row.id, "max_items", e.target.value)} /></td>
                  <td className="num"><input className="bo-inline-input" type="number" min="1" value={draft.loan_days ?? 0} onChange={(e) => onChangePolicy(row.id, "loan_days", e.target.value)} /></td>
                  <td className="num"><input className="bo-inline-input" type="number" min="1" value={draft.max_renewals ?? 0} onChange={(e) => onChangePolicy(row.id, "max_renewals", e.target.value)} /></td>
                  <td className="num"><input className="bo-inline-input" type="number" min="0" value={draft.fine_per_day ?? 0} onChange={(e) => onChangePolicy(row.id, "fine_per_day", e.target.value)} /></td>
                  <td className="num"><input className="bo-inline-input" type="number" min="0" value={draft.max_debt ?? 0} onChange={(e) => onChangePolicy(row.id, "max_debt", e.target.value)} /></td>
                  <td>
                    <button type="button" className="desk-sm-btn" disabled={Boolean(busyKey)} onClick={() => onSavePolicy(row.id)}>
                      Lưu
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  if (section === "gop-trung") {
    return (
      <div className="report-table-wrap">
        <table className="report-table">
          <thead>
            <tr>
              <th>Bản ghi trùng (sẽ gộp)</th>
              <th>Bản ghi chuẩn (giữ lại)</th>
              <th className="num">Độ tương đồng</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {items.map((pair) => (
              <tr key={`${pair.source_id}-${pair.target_id}`}>
                <td>{pair.source_name} <small>({pair.source_count ?? 0} tài liệu)</small></td>
                <td><strong>{pair.target_name}</strong> <small>({pair.target_count ?? 0} tài liệu)</small></td>
                <td className="num">{Math.round((pair.similarity ?? 0) * 100)}%</td>
                <td>
                  <button type="button" className="desk-sm-btn" disabled={Boolean(busyKey)} onClick={() => onAskMerge(pair)}>
                    Gộp vào bản chuẩn
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="report-table-wrap">
      <table className="report-table">
        <thead>
          <tr>
            <th>Thời điểm</th>
            <th>Người thực hiện</th>
            <th>Phân hệ</th>
            <th>Chi tiết thay đổi</th>
          </tr>
        </thead>
        <tbody>
          {items.map((log, idx) => (
            <tr key={log.id || idx}>
              <td className="num">{formatShortDate(log.created_at) || "—"}</td>
              <td><strong>{log.actor_name}</strong></td>
              <td><span className="bo-pill">{log.source_table}</span></td>
              <td>{log.summary}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
