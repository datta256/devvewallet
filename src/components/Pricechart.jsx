import { LineChart, Line, ResponsiveContainer, YAxis } from "recharts";

const sampleData = [
  { v: 0.32 }, { v: 0.34 }, { v: 0.33 }, { v: 0.36 }, { v: 0.35 },
  { v: 0.39 }, { v: 0.38 }, { v: 0.41 }, { v: 0.40 }, { v: 0.44 },
  { v: 0.43 }, { v: 0.46 }, { v: 0.45 }, { v: 0.47 }, { v: 0.46 },
  { v: 0.48 }, { v: 0.49 }, { v: 0.50 }, { v: 0.49 }, { v: 0.50 }
];

/**
 * NeonChart
 * props:
 * - data: array of { v: number }
 * - mode: "green" | "red"
 */
export default function Pricechart({ data = sampleData, mode = "green" }) {
  const isGreen = mode === "green";

  const stroke = isGreen ? "#22ff88" : "#ff4d4f";

  // Find min and max values for proper scaling
  const values = data.map(d => d.v);
  const minValue = Math.min(...values);
  const maxValue = Math.max(...values);
  
  // Determine if viewport is mobile to adjust rendering
  const isMobile = typeof window !== 'undefined' ? (window.innerWidth < 640) : false;

  // Add padding to the domain (more on mobile to avoid compression)
  const padding = ((maxValue - minValue) * (isMobile ? 0.12 : 0.08)) || (isMobile ? 0.15 : 0.1);
  const yMin = minValue - padding;
  const yMax = maxValue + padding;

  return (
    <div className="w-full h-[300px] sm:h-[340px] md:h-[420px] rounded-3xl p-4 sm:p-6 bg-gradient-to-b from-[#1b0a3d] to-[#090015]">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 8, left: 12 }}>
          <defs>
            <filter id="glow">
              <feGaussianBlur stdDeviation="4" result="coloredBlur" />
              <feMerge>
                <feMergeNode in="coloredBlur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <YAxis domain={[yMin, yMax]} hide={true} />

          {/* Main line with glow */}
          <Line
            type="monotone"
            dataKey="v"
            stroke={stroke}
            strokeWidth={isMobile ? 3 : 5}
            filter="url(#glow)"
            dot={false}
            activeDot={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
