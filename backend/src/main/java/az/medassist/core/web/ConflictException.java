package az.medassist.core.web;

/** The request conflicts with the current state (e.g. an already used invitation). */
public class ConflictException extends RuntimeException {
    public ConflictException(String message) { super(message, null, false, false); }
}
