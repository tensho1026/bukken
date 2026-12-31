import "./globals.css";
export const metadata = {
  title: "すまい帳 | 賃貸物件検索",
  description: "登録した物件を掲載サイト別に検索・比較",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
