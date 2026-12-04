import { TARGET } from "./redirect";

export default function Page() {
  return (
    <main style={{ fontFamily: "sans-serif", padding: "3rem 1.5rem", textAlign: "center", lineHeight: 1.6 }}>
      <p>페이지를 옮겼습니다. 잠시 후 이동합니다.</p>
      <p>
        <a href={TARGET}>{TARGET}</a>
      </p>
    </main>
  );
}
