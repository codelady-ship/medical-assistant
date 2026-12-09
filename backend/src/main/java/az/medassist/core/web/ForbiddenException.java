package az.medassist.core.web;

/** The caller is known to be allowed to see the resource but not to perform this action. */
public class ForbiddenException extends RuntimeException {
    public ForbiddenException(String message) { super(message, null, false, false); }
}
