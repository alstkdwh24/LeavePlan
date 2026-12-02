// tsconfig의 moduleResolution이 "node"라서 package.json exports의 "./v2" 타입을 찾지 못한다 - 실제 타입 파일로 이어 준다
declare module '@portone/browser-sdk/v2' {
    import PortOne from '@portone/browser-sdk/dist/v2/index';
    export * from '@portone/browser-sdk/dist/v2/index';
    export default PortOne;
}
