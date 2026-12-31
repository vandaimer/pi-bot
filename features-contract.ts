export {browserAddress,browserRequest} from './features/browser/contract.ts';
export {Links,PreviewRequest,PreviewResponse} from './features/previews/contract.ts';
export {CardBinding,CardGeneration,CardRequest,CardResponse} from './features/previews/contract.ts';
import * as files from './features/files/contract.ts'; // @feature files
export const actionFields={
 ...files.requestFields, // @feature files
};
export const responseFields={
 ...files.resultFields, // @feature files
};
