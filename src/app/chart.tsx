import {
  LineChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
export default function Chart({
  points,
}: {
  points: { at: string; rent?: number }[];
}) {
  return (
    <div style={{ height: 170 }}>
      <ResponsiveContainer>
        <LineChart data={points}>
          <XAxis
            dataKey="at"
            tickFormatter={(v) => new Date(v).toLocaleDateString("ja-JP")}
          />
          <YAxis domain={["auto", "auto"]} />
          <Tooltip />
          <Line
            dataKey="rent"
            name="賃料（円）"
            stroke="#c74b17"
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
