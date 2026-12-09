package az.medassist.core.web;

/** Not found OR not permitted — deliberately indistinguishable to the caller. */
public class NotFoundException extends RuntimeException {
    public NotFoundException() { super(null, null, false, false); }
}
