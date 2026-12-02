/** Transient status and error message banner. */
export default class StatusNotice {
    private timer?: number;

    constructor(private readonly element: HTMLElement) {}

    public show(message: string, isError = false): void {
        this.element.textContent = message;
        this.element.dataset.error = String(isError);
        this.element.setAttribute("role", isError ? "alert" : "status");
        this.element.dataset.open = "true";
        if (this.timer !== undefined) window.clearTimeout(this.timer);
        this.timer = window.setTimeout(() => {
            this.element.dataset.open = "false";
            this.timer = undefined;
        }, isError ? 4200 : 2600);
    }

    public dispose(): void {
        if (this.timer !== undefined) {
            window.clearTimeout(this.timer);
            this.timer = undefined;
        }

        this.element.dataset.open = "false";
    }
}
