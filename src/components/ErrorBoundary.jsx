import { Component } from 'react'

// 画面の表示中にエラーが起きても、真っ白にせず「読み込み直す」ボタンを出す
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error) {
    console.error('画面の表示に失敗しました', error)
  }

  componentDidUpdate(previousProps) {
    // 別の画面へ移ったら、エラーの表示を消してもう一度表示してみる
    if (this.state.error && previousProps.resetKey !== this.props.resetKey) this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div style={{ minHeight: '70vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '14px', padding: '24px', textAlign: 'center' }}>
        <div style={{ fontSize: '15px', fontWeight: '700' }}>うまく表示できませんでした</div>
        <button onClick={() => window.location.reload()} style={{ padding: '12px 24px', border: 'none', borderRadius: '12px', background: '#a8545e', color: '#fff', fontSize: '15px', fontWeight: '700', cursor: 'pointer' }}>
          読み込み直す
        </button>
      </div>
    )
  }
}
