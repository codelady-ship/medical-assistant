package az.medassist.core.web;

/** Failed login. The message is always the same so it reveals nothing about the account. */
public class UnauthorizedException extends RuntimeException {
    public UnauthorizedException() { super("Invalid or expired code", null, false, false); }
}
