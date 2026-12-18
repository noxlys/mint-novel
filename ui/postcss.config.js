export default {
  plugins: {
    'postcss-pxtorem': {
      // 设计稿宽 375：1rem = 屏宽 / 10，最大 45px（见 index.html）
      rootValue: 37.5,
      propList: ['*'],
      minPixelValue: 2,
      selectorBlackList: [/^html$/, /^:root$/],
      exclude: /node_modules/i,
    },
  },
}
